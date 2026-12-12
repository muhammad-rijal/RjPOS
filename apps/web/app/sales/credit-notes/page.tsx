'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { StatCard } from '@/components/common/StatCard';

interface CreditNoteItem {
  id: string;
  creditNoteNumber: string;
  creditDate: string;
  customerId: string;
  outletId?: string;
  salesInvoiceId?: string | null;
  salesInvoice?: {
    id: string;
    invoiceNumber: string;
    termsOfPayment?: string;
    salesOrderId?: string;
    salesOrder?: { id: string; orderNumber: string; posSessionId?: string | null };
  };
  reason: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  appliedAmount: number;
  remainingAmount: number;
  status: 'DRAFT' | 'APPROVED' | 'PARTIALLY_APPLIED' | 'FULLY_APPLIED' | 'APPLIED' | 'CANCELLED';
  notes?: string;
  customer?: {
    id: string;
    code: string;
    name: string;
    phone?: string;
  };
  outlet?: {
    id: string;
    name: string;
  };
  lines?: {
    id?: string;
    description: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }[];
}

interface InvoiceOptionItem {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: string;
  customerName?: string;
  outletId?: string;
  outletName?: string;
  totalAmount: number;
  outstandingAmount: number;
  status: string;
  termsOfPayment?: string;
}

export default function SalesCreditNotesPage() {
  const { locale, t } = useI18n();
  const { activeOutlet, selectedOutletIds } = useAuth();

  const [creditNotes, setCreditNotes] = useState<CreditNoteItem[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<InvoiceOptionItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'POS' | 'TOP' | 'MANUAL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Detail Modal
  const [selectedCN, setSelectedCN] = useState<CreditNoteItem | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  // Issue Credit Note Modal State
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issueCustomerId, setIssueCustomerId] = useState('');
  const [issueOutletId, setIssueOutletId] = useState('');
  const [issueSalesInvoiceId, setIssueSalesInvoiceId] = useState('');
  const [issueReason, setIssueReason] = useState((locale === 'id' ? 'Retur Barang / Koreksi Faktur' : 'Goods Return / Invoice Correction'));
  const [issueNotes, setIssueNotes] = useState('');
  // Supervisor list for PIN authorization
  const [supervisors, setSupervisors] = useState<any[]>([]);
  const [issueSupervisorUserId, setIssueSupervisorUserId] = useState('');
  const [issueSupervisorPin, setIssueSupervisorPin] = useState('');
  const [issueLines, setIssueLines] = useState<{ description: string; quantity: number; unitPrice: number; subtotal: number }[]>([
    { description: 'Kompensasi retur barang / koreksi harga faktur', quantity: 1, unitPrice: 50000, subtotal: 50000 },
  ]);
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);

  // Invoice Picker Modal (Sub-modal)
  const [invoicePickerOpen, setInvoicePickerOpen] = useState(false);
  const [invoiceSearchQuery, setInvoiceSearchQuery] = useState('');

  // Approve Modal
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [targetApproveCn, setTargetApproveCn] = useState<CreditNoteItem | null>(null);
  const [approveSupervisorUserId, setApproveSupervisorUserId] = useState('');
  const [supervisorPin, setSupervisorPin] = useState('');
  const [isApproving, setIsApproving] = useState(false);

  // Apply to Invoice Modal
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [targetApplyCn, setTargetApplyCn] = useState<CreditNoteItem | null>(null);
  const [applyInvoiceId, setApplyInvoiceId] = useState('');
  const [applyAmount, setApplyAmount] = useState<number>(0);
  const [openInvoices, setOpenInvoices] = useState<any[]>([]);
  const [isApplying, setIsApplying] = useState(false);

  const showToast = (text: string, type: 'success' | 'error') => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 4500);
  };

  const latestReqIdRef = useRef(0);

  const loadData = async () => {
    const reqId = ++latestReqIdRef.current;
    setLoading(true);
    try {
      const [cnRes, custRes, outRes, invRes, supRes] = await Promise.all([
        api.get<CreditNoteItem[]>('/finance/credit-notes').catch(() => []),
        api.get<any[]>('/contacts/customers').catch(() => []),
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<any[]>('/pos/invoices').catch(() => []),
        api.get<any[]>('/company/supervisors').catch(() => []),
      ]);

      if (reqId === latestReqIdRef.current) {
        setCreditNotes(Array.isArray(cnRes) ? cnRes : (cnRes as any)?.data || []);
        const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.data || [];
        const outList = Array.isArray(outRes) ? outRes : (outRes as any)?.data || [];
        const rawInvList = Array.isArray(invRes) ? invRes : (invRes as any)?.data || [];
        const sups = Array.isArray(supRes) ? supRes : (supRes as any)?.data || [];

        // Format invoices
        const formattedInvoices: InvoiceOptionItem[] = rawInvList.map((inv: any) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.invoiceDate,
          customerId: inv.customerId,
          customerName: inv.customer?.name || inv.customerName || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer'),
          outletId: inv.outletId,
          outletName: inv.outlet?.name,
          totalAmount: Number(inv.totalAmount || 0),
          outstandingAmount: Number(inv.outstandingAmount || inv.remainingAmount || 0),
          status: inv.status,
          termsOfPayment: inv.termsOfPayment,
        }));

        setCustomers(custList);
        setOutlets(outList);
        setInvoices(formattedInvoices);
        setSupervisors(sups);

        if (activeOutlet?.id) {
          setIssueOutletId(activeOutlet.id);
        } else if (outList.length > 0 && !issueOutletId) {
          setIssueOutletId(outList[0].id);
        }
      }
    } catch (e) {
      if (reqId === latestReqIdRef.current) {
        console.error('Failed to load credit notes:', e);
      }
    } finally {
      if (reqId === latestReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedOutletIds]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, sourceFilter, statusFilter]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setIssueModalOpen(false);
      setInvoicePickerOpen(false);
      setApproveModalOpen(false);
      setApplyModalOpen(false);
      setTargetApproveCn(null);
      setTargetApplyCn(null);
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const fmtCurrency = (v: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    })
      .format(Number(v || 0))
      .replace(/\u00a0/g, ' ');
  const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleDateString(currencyLocale, { dateStyle: 'medium' }) : '-';

  // Helper untuk menentukan asal Credit Note
  const detectSource = (cn: CreditNoteItem): 'POS' | 'TOP' | 'MANUAL' => {
    const text = `${cn.reason || ''} ${cn.notes || ''}`.toUpperCase();
    if (text.includes('RET-') || text.includes('SALES RETURN') || text.includes('RETUR PENJUALAN')) {
      return 'POS';
    }
    if (cn.salesInvoice?.termsOfPayment && cn.salesInvoice.termsOfPayment !== 'CASH') {
      return 'TOP';
    }
    if (cn.salesInvoiceId) {
      return 'TOP';
    }
    return 'MANUAL';
  };

  // Helper saat memilih invoice dari picker
  const handleSelectInvoice = (inv: InvoiceOptionItem) => {
    setIssueSalesInvoiceId(inv.id);
    if (inv.customerId) {
      setIssueCustomerId(inv.customerId);
    }
    if (inv.outletId) {
      setIssueOutletId(inv.outletId);
    }
    setInvoicePickerOpen(false);
  };

  // Helper submit Issue CN
  const handleSaveIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueCustomerId || !issueOutletId) {
      showToast(locale === 'id' ? 'Pilih pelanggan dan outlet penerbit' : 'Select customer and issuing outlet', 'error');
      return;
    }

    setIsSubmittingIssue(true);
    try {
      const payload = {
        outletId: issueOutletId,
        customerId: issueCustomerId,
        salesInvoiceId: issueSalesInvoiceId || undefined,
        reason: issueReason,
        notes: issueNotes,
        supervisorPin: issueSupervisorPin || undefined,
        supervisorUserId: issueSupervisorUserId || undefined,
        lines: issueLines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
        })),
      };

      await api.post('/finance/credit-notes', payload);

      setIssueModalOpen(false);
      showToast(locale === 'id' ? 'Nota Kredit berhasil diterbitkan!' : 'Credit Note issued successfully!', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal menyimpan Credit Note' : 'Failed to save Credit Note'), 'error');
    } finally {
      setIsSubmittingIssue(false);
    }
  };

  // Helper Approve CN
  const handleApproveCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetApproveCn) return;

    setIsApproving(true);
    try {
      await api.post(`/finance/credit-notes/${targetApproveCn.id}/approve`, {
        supervisorPin: supervisorPin || undefined,
        supervisorUserId: approveSupervisorUserId || undefined,
      });

      setApproveModalOpen(false);
      showToast(locale === 'id' ? `Nota Kredit #${targetApproveCn.creditNoteNumber} disetujui (APPROVED)!` : 'Credit Note approved!', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal menyetujui Nota Kredit' : 'Failed to approve Credit Note'), 'error');
    } finally {
      setIsApproving(false);
    }
  };

  // Helper Open Apply Modal
  const openApplyModal = async (cn: CreditNoteItem) => {
    setTargetApplyCn(cn);
    setApplyAmount(cn.remainingAmount);
    setApplyInvoiceId('');
    setOpenInvoices([]);
    setApplyModalOpen(true);

    try {
      const targetOutId = cn.outletId || (activeOutlet?.id && activeOutlet.id !== 'ALL' ? activeOutlet.id : '');
      const outletParam = targetOutId ? `&outletId=${targetOutId}` : '';
      const debts: any = await api.get(`/finance/ar/debts?customerId=${cn.customerId}${outletParam}`);
      const debtList = Array.isArray(debts) ? debts : debts?.data || [];
      const openInvs = debtList.map((d: any) => ({
        value: d.salesInvoiceId,
        label: `${d.salesInvoice?.invoiceNumber || 'INV'} — Sisa Tagihan: Rp ${Number(d.remainingAmount || 0).toLocaleString('id-ID')}`,
        remaining: d.remainingAmount,
      }));
      setOpenInvoices(openInvs);
      if (openInvs.length > 0) setApplyInvoiceId(openInvs[0].value);
    } catch (e) {
      console.error('Failed to load open invoices:', e);
    }
  };

  // Helper Apply CN
  const handleApplyCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetApplyCn || !applyInvoiceId) {
      showToast(locale === 'id' ? 'Pilih faktur yang akan dipotongkan saldo kredit' : 'Select target invoice to apply credit', 'error');
      return;
    }

    setIsApplying(true);
    try {
      await api.post(`/finance/credit-notes/${targetApplyCn.id}/apply`, {
        salesInvoiceId: applyInvoiceId,
        amount: applyAmount,
      });

      setApplyModalOpen(false);
      showToast(locale === 'id' ? 'Nota Kredit berhasil dipotongkan ke faktur penjualan!' : 'Credit Note applied to invoice successfully!', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memotongkan ke faktur' : 'Failed to apply to invoice'), 'error');
    } finally {
      setIsApplying(false);
    }
  };

  // KPI Calculations
  const totalIssuedAmount = creditNotes.reduce((sum, c) => sum + Number(c.totalAmount || 0), 0);
  const posRefundAmount = creditNotes
    .filter((c) => detectSource(c) === 'POS')
    .reduce((sum, c) => sum + Number(c.totalAmount || 0), 0);
  const topRefundAmount = creditNotes
    .filter((c) => detectSource(c) === 'TOP')
    .reduce((sum, c) => sum + Number(c.totalAmount || 0), 0);
  const totalRemainingCredit = creditNotes.reduce((sum, c) => sum + Number(c.remainingAmount || 0), 0);

  // Filtering
  const filteredNotes = creditNotes.filter((c) => {
    const src = detectSource(c);

    if (sourceFilter !== 'ALL' && src !== sourceFilter) return false;
    if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;

    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.creditNoteNumber.toLowerCase().includes(q) ||
      c.customer?.name?.toLowerCase().includes(q) ||
      c.customer?.code?.toLowerCase().includes(q) ||
      c.reason?.toLowerCase().includes(q) ||
      c.salesInvoice?.invoiceNumber?.toLowerCase().includes(q) ||
      c.notes?.toLowerCase().includes(q)
    );
  });

  const paginatedNotes = filteredNotes.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Selected Invoice Object for Display in Issue Modal
  const selectedInvoiceObj = invoices.find((inv) => inv.id === issueSalesInvoiceId);

  // Filtered invoices for picker modal
  const filteredPickerInvoices = invoices.filter((inv) => {
    const targetOutId = issueOutletId || (activeOutlet?.id && activeOutlet.id !== 'ALL' ? activeOutlet.id : '');
    if (targetOutId && inv.outletId && inv.outletId !== targetOutId) return false;
    if (issueCustomerId && inv.customerId !== issueCustomerId) return false;
    if (!invoiceSearchQuery.trim()) return true;
    const q = invoiceSearchQuery.toLowerCase();
    return (
      inv.invoiceNumber.toLowerCase().includes(q) ||
      (inv.customerName && inv.customerName.toLowerCase().includes(q)) ||
      (inv.outletName && inv.outletName.toLowerCase().includes(q))
    );
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Toast Notification */}
      {toastMsg && (
        <div
          style={{
            position: 'fixed',
            top: '20px',
            right: '20px',
            zIndex: 999999,
            padding: '12px 20px',
            borderRadius: '8px',
            background: toastMsg.type === 'success' ? 'var(--color-success)' : 'var(--color-danger)',
            color: '#FFFFFF',
            fontWeight: 600,
            boxShadow: '0 4px 14px rgba(0,0,0,0.2)',
          }}
        >
          {toastMsg.text}
        </div>
      )}

      {/* Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <span>{t('nav.salesOperations')}</span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{t('sales.creditNotesTitle')}</span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '6px' }}>{t('sales.creditNotesTitle')}</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
            {locale === 'id'
              ? 'Kelola saldo kredit pelanggan dari retur otomatis kasir POS, faktur TOP, pemotongan piutang, dan penyesuaian harga.'
              : 'Manage customer credit balances from POS returns, TOP invoices, AR deductions, and price adjustments.'}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (activeOutlet && activeOutlet.id === 'ALL') {
                showToast((locale === 'id' ? 'Silakan pilih cabang outlet aktif spesifik pada Header sebelum menerbitkan Nota Kredit.' : 'Please select a specific active outlet in the Header before issuing a Credit Note.'), 'error');
                return;
              }
              setIssueOutletId(activeOutlet?.id || outlets[0]?.id || '');
              setIssueCustomerId('');
              setIssueSalesInvoiceId('');
              setIssueReason((locale === 'id' ? 'Retur Barang / Koreksi Faktur' : 'Goods Return / Invoice Correction'));
              setIssueNotes('');
              setIssueSupervisorPin('');
              setIssueLines([{ description: 'Kompensasi retur barang / koreksi harga faktur', quantity: 1, unitPrice: 50000, subtotal: 50000 }]);
              setIssueModalOpen(true);
            }}
          >
            {locale === 'id' ? 'Terbitkan Nota Kredit' : 'Issue Credit Note'}
          </button>
        </div>
      </div>

      {/* Navigation Sub-Tabs: Sales vs PO Clarification */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '2px solid var(--border-color)', paddingBottom: '8px' }}>
        <div
          style={{
            padding: '8px 16px',
            borderRadius: '6px 6px 0 0',
            fontWeight: 700,
            fontSize: '14px',
            background: 'var(--brand-ocean-light, rgba(37, 141, 203, 0.12))',
            color: 'var(--brand-ocean)',
            borderBottom: '2px solid var(--brand-ocean)',
            marginBottom: '-10px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <span>{locale === 'id' ? 'Nota Kredit Pelanggan (Penjualan / Piutang)' : 'Customer Credit Notes (Sales / AR)'}</span>
        </div>

        <Link
          href="/procurement/returns"
          style={{
            padding: '8px 16px',
            borderRadius: '6px',
            fontWeight: 600,
            fontSize: '14px',
            color: 'var(--text-muted)',
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            transition: 'background 0.2s',
          }}
        >
          <span>{locale === 'id' ? 'Retur Pembelian Supplier (Debit Note / PO) →' : 'Supplier Purchase Returns (PO Debit Notes) →'}</span>
        </Link>
      </div>

      {/* Info Callout Banner for Clear Workflow */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          borderLeft: '4px solid var(--brand-ocean)',
          borderRadius: '8px',
          padding: '14px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ fontSize: '13px', lineHeight: '1.6', color: 'var(--text-main)' }}>
          <strong>{locale === 'id' ? "Panduan Sumber Dokumen:" : "Document Source Guide:"}</strong>
          <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
            <li>
              <strong>{locale === 'id' ? "Auto Kasir POS" : "Auto POS Cashier"}</strong>: {(locale === 'id' ? "Terbentuk otomatis saat kasir memproses retur penjualan pelanggan di Kasir POS." : "Created automatically when the cashier processes a customer sales return at the POS.")}
            </li>
            <li>
              <strong>{locale === 'id' ? "Faktur TOP / Piutang" : "TOP / Receivable Invoice"}</strong>: {(locale === 'id' ? "Terbit untuk pemotongan/koreksi atas faktur penjualan kredit (TOP)." : "Issued for deductions/corrections on credit (TOP) sales invoices.")}
            </li>
            <li>
              <strong>{locale === 'id' ? "Retur Pembelian PO" : "PO Purchase Return"}</strong>: {(locale === 'id' ? "Untuk pengembalian barang PO ke Supplier, gunakan menu" : "To return PO goods to a Supplier, use the menu")}{' '}
              <Link href="/procurement/returns" style={{ color: 'var(--brand-ocean)', fontWeight: 700 }}>
                {locale === 'id' ? "Retur Pembelian (Procurement)" : "Purchase Returns (Procurement)"}
              </Link>{' '}
              {locale === 'id' ? "karena otomatis memotong tagihan hutang supplier (AP)." : "because it automatically reduces the supplier payable (AP)."}
            </li>
          </ul>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        <StatCard
          label={<>{locale === 'id' ? 'Total Saldo Kredit Diterbitkan' : 'Total Issued Credit'}</>}
          value={<>{fmtCurrency(totalIssuedAmount)}</>}
          hint={<>{creditNotes.length} {locale === 'id' ? 'total nota diterbitkan' : 'total credit notes'}</>}
        />

        <StatCard

          label={<>{locale === 'id' ? 'Auto Kasir POS (Retur Ritel)' : 'POS Retail Returns'}</>}

          value={<>{fmtCurrency(posRefundAmount)}</>}

          hint={<>{locale === 'id' ? 'Otomatis dari modul Kasir POS' : 'Auto-generated from POS'}</>}

        />

        <StatCard

          label={<>{locale === 'id' ? 'Faktur TOP (Piutang AR)' : 'TOP Invoices'}</>}

          value={<>{fmtCurrency(topRefundAmount)}</>}

          hint={<>{locale === 'id' ? 'Potongan faktur kredit pelanggan' : 'B2B credit invoice deductions'}</>}

        />

        <StatCard

          label={<>{locale === 'id' ? 'Sisa Saldo Kredit Tersedia' : 'Available Unapplied Credit'}</>}

          value={<>{fmtCurrency(totalRemainingCredit)}</>}

          hint={<>{locale === 'id' ? 'Siap diaplikasikan ke faktur' : 'Ready to apply towards debts'}</>}

        />
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="form-control"
            placeholder={locale === 'id' ? 'Cari no. credit note, pelanggan, alasan, faktur...' : 'Search credit note no, customer, reason, invoice...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: '320px' }}
          />

          {/* Source Filter */}
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Sumber:</span>
            {[
              { id: 'ALL', label: locale === 'id' ? 'Semua Sumber' : 'All' },
              { id: 'POS', label: 'Auto POS' },
              { id: 'TOP', label: (locale === 'id' ? 'Faktur TOP' : 'TOP Invoice') },
              { id: 'MANUAL', label: 'Manual' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                className={`btn btn-sm ${sourceFilter === s.id ? 'btn-primary' : 'btn-ghost'}`}
                style={{ border: sourceFilter === s.id ? 'none' : '1px solid var(--border-color)', fontSize: '12px' }}
                onClick={() => setSourceFilter(s.id as any)}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Status Filter */}
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Status:</span>
            <select
              className="form-control"
              style={{ width: '150px', fontSize: '12px', height: '32px', padding: '2px 8px' }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">{locale === 'id' ? 'Semua Status' : 'All Status'}</option>
              <option value="DRAFT">DRAFT</option>
              <option value="APPROVED">APPROVED</option>
              <option value="APPLIED">APPLIED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>

          <span style={{ fontSize: '13px', color: 'var(--text-muted)', marginLeft: 'auto' }}>
            {locale === 'id' ? `Menampilkan ${filteredNotes.length} dokumen` : `Showing ${filteredNotes.length} documents`}
          </span>
        </div>
      </div>

      {/* Credit Notes Table */}
      <div className="card">
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('sales.creditNoteNumber')}</th>
                <th>{t('sales.creditDate')}</th>
                <th>{locale === 'id' ? 'Sumber Asal' : 'Origin Source'}</th>
                <th>{t('sales.customer')}</th>
                <th>{locale === 'id' ? 'Alasan Retur / Catatan' : 'Reason / Notes'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai' : 'Total Amount'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Saldo' : 'Remaining'}</th>
                <th style={{ textAlign: 'center' }}>Status</th>
                <th style={{ textAlign: 'center' }}>{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    {t('common.loading')}
                  </td>
                </tr>
              ) : filteredNotes.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    {t('sales.noCreditNotes')}
                  </td>
                </tr>
              ) : (
                paginatedNotes.map((cn) => {
                  const src = detectSource(cn);

                  return (
                    <tr key={cn.id}>
                      <td>
                        <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--brand-ocean)' }}>
                          {cn.creditNoteNumber}
                        </strong>
                        {cn.outlet?.name && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {cn.outlet.name}
                          </div>
                        )}
                      </td>
                      <td>{fmtDate(cn.creditDate)}</td>
                      <td>
                        {src === 'POS' ? (
                          <span
                            className="badge badge-warning"
                            style={{ fontSize: '11px', padding: '4px 8px', borderRadius: '4px', fontWeight: 600 }}
                            title={locale === 'id' ? "Terbentuk otomatis dari modul Retur Kasir POS" : "Created automatically from the POS Cashier Return module"}
                          >
                            {locale === 'id' ? "Auto Kasir POS" : "Auto POS Cashier"}
                          </span>
                        ) : src === 'TOP' ? (
                          <div>
                            <span
                              className="badge badge-info"
                              style={{ fontSize: '11px', padding: '4px 8px', borderRadius: '4px', fontWeight: 600 }}
                              title={locale === 'id' ? "Terbit dari Faktur Penjualan TOP / Piutang AR" : "Issued from a TOP Sales Invoice / AR Receivable"}
                            >
                              {locale === 'id' ? "Faktur TOP" : "TOP Invoice"}
                            </span>
                            {cn.salesInvoice?.invoiceNumber && (
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: '2px' }}>
                                #{cn.salesInvoice.invoiceNumber}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span
                            className="badge badge-secondary"
                            style={{ fontSize: '11px', padding: '4px 8px', borderRadius: '4px', fontWeight: 600 }}
                            title={locale === 'id' ? "Diterbitkan manual oleh Backoffice / Finance" : "Issued manually by Backoffice / Finance"}
                          >
                            Manual
                          </span>
                        )}
                      </td>
                      <td>
                        <strong style={{ color: 'var(--text-main)' }}>{cn.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong>
                        {cn.customer?.code && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{cn.customer.code}</div>
                        )}
                      </td>
                      <td style={{ maxWidth: '220px' }}>
                        <div style={{ fontWeight: 500, fontSize: '13px' }}>{cn.reason || '-'}</div>
                        {cn.notes && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {cn.notes}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--color-danger)' }}>
                        {fmtCurrency(cn.totalAmount)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: cn.remainingAmount > 0 ? 'var(--color-success)' : 'var(--text-muted)' }}>
                        {fmtCurrency(cn.remainingAmount)}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span
                          className={`badge ${
                            cn.status === 'APPROVED'
                              ? 'badge-success'
                              : cn.status === 'DRAFT'
                              ? 'badge-warning'
                              : cn.status === 'APPLIED' || cn.status === 'FULLY_APPLIED'
                              ? 'badge-info'
                              : 'badge-secondary'
                          }`}
                          style={{ fontSize: '11px', textTransform: 'uppercase' }}
                        >
                          {cn.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <ActionMenu
                          items={[
                            {
                              label: (locale === 'id' ? 'Detail Rincian' : 'Details'),
                              icon: '🔍',
                              onClick: () => {
                                setSelectedCN(cn);
                                setDetailModalOpen(true);
                              },
                            },
                            ...(cn.status === 'DRAFT'
                              ? [
                                  {
                                    label: 'Approve (Otorisasi PIN)',
                                    icon: '✅',
                                    onClick: () => {
                                      setTargetApproveCn(cn);
                                      setSupervisorPin('');
                                      setApproveModalOpen(true);
                                    },
                                  },
                                ]
                              : []),
                            ...(cn.status === 'APPROVED' && cn.remainingAmount > 0
                              ? [
                                  {
                                    label: (locale === 'id' ? 'Gunakan ke Faktur (Apply)' : 'Apply to Invoice'),
                                    icon: '⚡',
                                    onClick: () => {
                                      openApplyModal(cn);
                                    },
                                  },
                                ]
                              : []),
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filteredNotes.length > pageSize && (
          <div style={{ padding: '16px' }}>
            <Pagination
              currentPage={currentPage}
              pageSize={pageSize}
              totalItems={filteredNotes.length}
              onPageChange={(p) => setCurrentPage(p)}
            />
          </div>
        )}
      </div>

      {/* MODAL 1: ISSUE CREDIT NOTE (USING STANDARD .modal-card) */}
      <ModalPortal isOpen={issueModalOpen} onClose={() => setIssueModalOpen(false)}>
        <div
          className="modal-card modal-card-lg"
          style={{
            maxWidth: '820px',
            width: '95vw',
            maxHeight: '92vh',
            display: 'flex',
            flexDirection: 'column',
            padding: '24px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.35)',
            overflow: 'hidden',
          }}
          onClick={(e) => e.stopPropagation()}
        >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid var(--border-subtle)' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>{locale === 'id' ? 'Terbitkan Nota Kredit Penjualan (Credit Note)' : 'Issue Sales Credit Note'}</span>
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
                  {locale === 'id'
                    ? 'Buat nota kredit pelanggan untuk kompensasi retur, koreksi harga, atau pemotongan faktur tagihan.'
                    : 'Create customer credit note for return allowances, price corrections, or invoice deductions.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIssueModalOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '20px',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '4px 8px',
                  borderRadius: '4px',
                }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveIssue} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              {/* Scrollable Body */}
              <div
                style={{
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '18px',
                  flex: 1,
                  paddingRight: '6px',
                }}
              >
                {/* Section 1: Entitas & Rujukan Faktur */}
                <div
                  style={{
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '12px', color: 'var(--brand-ocean)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {locale === 'id' ? "1. Informasi Outlet & Pelanggan" : "1. Outlet & Customer Information"}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                    <div>
                      <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>
                        Outlet Penerbit (Mengikuti Header Aktif) <span style={{ color: 'var(--color-danger)' }}>*</span>
                      </label>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: 'var(--radius-md)',
                          minHeight: '38px',
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: '13px' }}>
                          {outlets.find((o) => o.id === issueOutletId)?.name || activeOutlet?.name || 'Outlet'}
                        </span>
                        <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>
                          {locale === 'id' ? "Otomatis" : "Automatic"}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>
                        Pelanggan <span style={{ color: 'var(--color-danger)' }}>*</span>
                      </label>
                      <SearchableSelect
                        options={customers.map((c) => ({
                          value: c.id,
                          label: c.name,
                          subLabel: c.code ? `Kode: ${c.code}` : undefined,
                        }))}
                        value={issueCustomerId}
                        onChange={(val) => {
                          setIssueCustomerId(val);
                          // Reset sales invoice if customer changes
                          if (issueSalesInvoiceId) {
                            const inv = invoices.find((i) => i.id === issueSalesInvoiceId);
                            if (inv && inv.customerId !== val) {
                              setIssueSalesInvoiceId('');
                            }
                          }
                        }}
                        placeholder={locale === 'id' ? "Pilih Pelanggan Terdaftar" : "Select Registered Customer"}
                        searchPlaceholder={locale === 'id' ? "Ketik nama atau kode pelanggan..." : 'Type customer name or code...'}
                      />
                    </div>
                  </div>

                  {/* Rujukan Faktur dengan Searchable Select & Search Button */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <label style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-main)', margin: 0 }}>
                        {locale === 'id' ? "Rujukan Faktur Penjualan (Opsional)" : "Sales Invoice Reference (Optional)"}
                      </label>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        style={{ color: 'var(--brand-ocean)', fontWeight: 600, fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px', padding: '2px 8px' }}
                        onClick={() => {
                          setInvoiceSearchQuery('');
                          setInvoicePickerOpen(true);
                        }}
                      >
                        <span>{locale === 'id' ? 'Buka Pencarian Faktur Lengkap' : 'Open Full Invoice Search'}</span>
                      </button>
                    </div>

                    {selectedInvoiceObj ? (
                      <div
                        style={{
                          background: 'var(--color-info-bg)',
                          border: '1px solid var(--brand-ocean)',
                          borderRadius: 'var(--radius-md)',
                          padding: '12px 16px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '12px',
                        }}
                      >
                        <div style={{ fontSize: '13px', lineHeight: '1.5' }}>
                          <strong style={{ color: 'var(--brand-ocean)', fontSize: '14px' }}>#{selectedInvoiceObj.invoiceNumber}</strong>
                          <span style={{ color: 'var(--text-muted)', marginLeft: '8px' }}>({fmtDate(selectedInvoiceObj.invoiceDate)})</span>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Pelanggan: <strong>{selectedInvoiceObj.customerName}</strong> | Total: <strong>{fmtCurrency(selectedInvoiceObj.totalAmount)}</strong> {locale === 'id' ? "| Sisa Tagihan (AR):" : "| Outstanding (AR):"} <strong style={{ color: 'var(--color-danger)' }}>{fmtCurrency(selectedInvoiceObj.outstandingAmount)}</strong>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          style={{ color: 'var(--color-danger)', fontSize: '12px', fontWeight: 600 }}
                          onClick={() => setIssueSalesInvoiceId('')}
                        >
                          {locale === 'id' ? "✕ Hapus Rujukan" : "✕ Remove Reference"}
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px', alignItems: 'center' }}>
                        <SearchableSelect
                          options={[
                            { value: '', label: (locale === 'id' ? '-- Tanpa Rujukan Faktur Khusus (Manual CN) --' : '-- No Specific Invoice Reference (Manual CN) --') },
                            ...invoices
                              .filter((inv) => {
                                const targetOutId = issueOutletId || (activeOutlet?.id && activeOutlet.id !== 'ALL' ? activeOutlet.id : '');
                                if (targetOutId && inv.outletId && inv.outletId !== targetOutId) return false;
                                return !issueCustomerId || inv.customerId === issueCustomerId;
                              })
                              .map((inv) => ({
                                value: inv.id,
                                label: `#${inv.invoiceNumber} — ${inv.customerName}`,
                                subLabel: `Total: ${fmtCurrency(inv.totalAmount)} | Sisa Tagihan: ${fmtCurrency(inv.outstandingAmount)}`,
                                badge: inv.termsOfPayment ? `TOP: ${inv.termsOfPayment}` : undefined,
                              })),
                          ]}
                          value={issueSalesInvoiceId}
                          onChange={(val) => {
                            setIssueSalesInvoiceId(val);
                            const inv = invoices.find((i) => i.id === val);
                            if (inv && inv.customerId) {
                              setIssueCustomerId(inv.customerId);
                            }
                            if (inv && inv.outletId) {
                              setIssueOutletId(inv.outletId);
                            }
                          }}
                          placeholder={locale === 'id' ? "Cari No. Faktur Penjualan..." : "Search Sales Invoice No..."}
                          searchPlaceholder={locale === 'id' ? "Ketik No. Faktur (misal: INV-2026...)" : 'Type Invoice No. (e.g. INV-2026...)'}
                        />

                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ height: '38px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '6px' }}
                          onClick={() => {
                            setInvoiceSearchQuery('');
                            setInvoicePickerOpen(true);
                          }}
                        >
                          <span>{locale === 'id' ? "Cari di Tabel" : "Search in Table"}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Section 2: Alasan & Rincian Item */}
                <div
                  style={{
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '12px', color: 'var(--brand-ocean)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {locale === 'id' ? "2. Alasan & Rincian Kompensasi" : "2. Reason & Compensation Details"}
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>
                      Alasan Penerbitan Nota Kredit <span style={{ color: 'var(--color-danger)' }}>*</span>
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      value={issueReason}
                      onChange={(e) => setIssueReason(e.target.value)}
                      placeholder={locale === 'id' ? "Contoh: Barang cacat / rusak fisik, koreksi harga faktur, potongan retur" : "Example: Defective / physically damaged goods, invoice price correction, return deduction"}
                      required
                      style={{ height: '38px', width: '100%' }}
                    />
                  </div>

                  {/* Line Items Table */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-main)' }}>{locale === 'id' ? "Rincian Item Baris & Nilai:" : "Line Items & Value:"}</span>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() =>
                          setIssueLines([...issueLines, { description: 'Item kompensasi tambahan', quantity: 1, unitPrice: 0, subtotal: 0 }])
                        }
                      >
                        {locale === 'id' ? "Tambah Baris Item" : "Add Item Row"}
                      </button>
                    </div>

                    <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', overflow: 'hidden', background: 'var(--bg-surface)' }}>
                      <table className="data-table" style={{ margin: 0 }}>
                        <thead>
                          <tr>
                            <th style={{ width: '45%' }}>{locale === 'id' ? 'Deskripsi Item / Keterangan' : 'Item Description'}</th>
                            <th style={{ width: '15%', textAlign: 'center' }}>Qty</th>
                            <th style={{ width: '22%', textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan (Rp)' : 'Unit Price (Rp)'}</th>
                            <th style={{ width: '18%', textAlign: 'right' }}>{locale === 'id' ? 'Subtotal (Rp)' : 'Subtotal (Rp)'}</th>
                            <th style={{ width: '40px', textAlign: 'center' }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {issueLines.map((line, idx) => (
                            <tr key={idx}>
                              <td style={{ padding: '8px' }}>
                                <input
                                  type="text"
                                  className="form-control"
                                  placeholder={locale === 'id' ? "Deskripsi barang / alasan kompensasi" : "Item description / compensation reason"}
                                  value={line.description}
                                  onChange={(e) => {
                                    const updated = [...issueLines];
                                    if (updated[idx]) {
                                      updated[idx].description = e.target.value;
                                      setIssueLines(updated);
                                    }
                                  }}
                                  required
                                  style={{ height: '34px', fontSize: '13px', width: '100%' }}
                                />
                              </td>
                              <td style={{ padding: '8px' }}>
                                <input
                                  type="number"
                                  className="form-control"
                                  min="1"
                                  value={line.quantity}
                                  onChange={(e) => {
                                    const qty = Number(e.target.value) || 1;
                                    const updated = [...issueLines];
                                    if (updated[idx]) {
                                      updated[idx].quantity = qty;
                                      updated[idx].subtotal = qty * updated[idx].unitPrice;
                                      setIssueLines(updated);
                                    }
                                  }}
                                  required
                                  style={{ height: '34px', textAlign: 'center', fontSize: '13px', width: '100%' }}
                                />
                              </td>
                              <td style={{ padding: '8px' }}>
                                <input
                                  type="number"
                                  className="form-control"
                                  min="0"
                                  value={line.unitPrice}
                                  onChange={(e) => {
                                    const price = Number(e.target.value) || 0;
                                    const updated = [...issueLines];
                                    if (updated[idx]) {
                                      updated[idx].unitPrice = price;
                                      updated[idx].subtotal = updated[idx].quantity * price;
                                      setIssueLines(updated);
                                    }
                                  }}
                                  required
                                  style={{ height: '34px', textAlign: 'right', fontSize: '13px', width: '100%' }}
                                />
                              </td>
                              <td style={{ padding: '8px', textAlign: 'right', fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--text-main)' }}>
                                {fmtCurrency(line.quantity * line.unitPrice)}
                              </td>
                              <td style={{ padding: '8px', textAlign: 'center' }}>
                                {issueLines.length > 1 && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost"
                                    style={{ color: 'var(--color-danger)', padding: '4px 8px', fontSize: '14px' }}
                                    onClick={() => setIssueLines(issueLines.filter((_, i) => i !== idx))}
                                    title={locale === 'id' ? "Hapus baris" : "Remove row"}
                                  >
                                    ✕
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Total Summary Row */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        alignItems: 'center',
                        gap: '12px',
                        marginTop: '10px',
                        padding: '12px 16px',
                        background: 'var(--bg-surface)',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>{locale === 'id' ? "Total Nilai Kredit Diterbitkan:" : "Total Credit Issued:"}</span>
                      <strong style={{ fontSize: '18px', color: 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
                        {fmtCurrency(issueLines.reduce((s, l) => s + (l.quantity * l.unitPrice), 0))}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Section 3: Otorisasi & Memo Internal */}
                <div
                  style={{
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '16px',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                    gap: '14px',
                  }}
                >
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>
                      {locale === 'id' ? "Supervisor / Otorisator (Persetujuan Langsung)" : "Supervisor / Authorizer (Direct Approval)"}
                    </label>
                    <select
                      className="form-control"
                      value={issueSupervisorUserId}
                      onChange={(e) => setIssueSupervisorUserId(e.target.value)}
                      style={{ height: '38px', width: '100%', marginBottom: '8px' }}
                    >
                      <option value="">{locale === 'id' ? "-- Tanpa Persetujuan Instan (Status: DRAFT) --" : "-- No Instant Approval (Status: DRAFT) --"}</option>
                      {supervisors.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.displayName} ({s.roles?.join(', ') || 'Supervisor'})
                        </option>
                      ))}
                    </select>

                    <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>
                      PIN Supervisor
                    </label>
                    <input
                      type="password"
                      maxLength={6}
                      className="form-control"
                      placeholder={locale === 'id' ? "Masukkan 6 digit PIN (Opsional)" : "Enter 6-digit PIN (Optional)"}
                      value={issueSupervisorPin}
                      onChange={(e) => setIssueSupervisorPin(e.target.value)}
                      style={{ height: '38px', width: '100%' }}
                    />
                    <small style={{ color: 'var(--text-muted)', fontSize: '11px', display: 'block', marginTop: '4px' }}>
                      Jika Supervisor dan PIN valid diisi, status langsung <strong>APPROVED</strong> dan otomatis memotong faktur rujukan.
                    </small>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>
                      {locale === 'id' ? "Catatan / Memo Tambahan" : "Additional Notes / Memo"}
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder={locale === 'id' ? "Catatan internal audit / referensi" : "Internal audit notes / reference"}
                      value={issueNotes}
                      onChange={(e) => setIssueNotes(e.target.value)}
                      style={{ height: '38px', width: '100%' }}
                    />
                  </div>
                </div>
              </div>

              {/* Sticky Footer */}
              <div
                style={{
                  padding: '16px 0 0',
                  marginTop: '16px',
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '12px',
                }}
              >
                <button type="button" className="btn btn-secondary" onClick={() => setIssueModalOpen(false)}>
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmittingIssue} style={{ minWidth: '160px' }}>
                  {isSubmittingIssue ? 'Menyimpan...' : 'Terbitkan Nota Kredit'}
                </button>
              </div>
            </form>
          </div>
      </ModalPortal>

      {/* SUB-MODAL: INVOICE SEARCH PICKER (DEDICATED FULL POPUP) */}
      <ModalPortal isOpen={invoicePickerOpen} onClose={() => setInvoicePickerOpen(false)}>
        <div
          className="modal-card modal-card-lg"
          style={{
            maxWidth: '840px',
            width: '95vw',
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            padding: '24px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.35)',
            overflow: 'hidden',
          }}
          onClick={(e) => e.stopPropagation()}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px', paddingBottom: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>{locale === 'id' ? "Pilih Faktur Penjualan (Invoice Search)" : "Select Sales Invoice (Invoice Search)"}</span>
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? "Pilih faktur terbuka yang menjadi rujukan pemotongan atau retur nota kredit." : "Select the open invoice referenced by this credit note deduction or return."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInvoicePickerOpen(false)}
                style={{ background: 'none', border: 'none', fontSize: '20px', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <input
                type="text"
                className="form-control"
                placeholder={locale === 'id' ? "Ketik No. Faktur (misal: INV-2026...), Nama Pelanggan, atau Outlet..." : "Type Invoice No. (e.g. INV-2026...), Customer Name, or Outlet..."}
                value={invoiceSearchQuery}
                onChange={(e) => setInvoiceSearchQuery(e.target.value)}
                autoFocus
                style={{ height: '40px', width: '100%', fontSize: '14px' }}
              />
            </div>

            <div style={{ overflowY: 'auto', flex: 1, border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
              {filteredPickerInvoices.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)', fontSize: '13px' }}>
                  {locale === 'id' ? "Tidak ada faktur yang sesuai dengan kata kunci pencarian." : "No invoices match the search keyword."}
                </div>
              ) : (
                <table className="data-table" style={{ margin: 0 }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'No. Faktur' : 'Invoice #'}</th>
                      <th>{locale === 'id' ? 'Tanggal' : 'Date'}</th>
                      <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tagihan' : 'Total Amount'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Hutang (AR)' : 'Outstanding (AR)'}</th>
                      <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPickerInvoices.map((inv) => (
                      <tr key={inv.id}>
                        <td>
                          <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>
                            #{inv.invoiceNumber}
                          </strong>
                          {inv.termsOfPayment && (
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>TOP: {inv.termsOfPayment}</div>
                          )}
                        </td>
                        <td>{fmtDate(inv.invoiceDate)}</td>
                        <td>
                          <strong style={{ color: 'var(--text-main)' }}>{inv.customerName}</strong>
                          {inv.outletName && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{inv.outletName}</div>}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                          {fmtCurrency(inv.totalAmount)}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: inv.outstandingAmount > 0 ? 'var(--color-danger)' : 'var(--text-muted)' }}>
                          {fmtCurrency(inv.outstandingAmount)}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => handleSelectInvoice(inv)}
                          >
                            {locale === 'id' ? "Pilih Faktur" : "Select Invoice"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div style={{ padding: '14px 0 0', marginTop: '14px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setInvoicePickerOpen(false)}>
                {locale === 'id' ? "Tutup" : "Close"}
              </button>
            </div>
          </div>
      </ModalPortal>

      {/* MODAL 2: DETAIL CREDIT NOTE */}
      <ModalPortal isOpen={detailModalOpen && !!selectedCN} onClose={() => setDetailModalOpen(false)}>
        {selectedCN && (
          <div
            className="modal-card"
            style={{
              maxWidth: '640px',
              width: '95vw',
              padding: '24px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.35)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-main)' }}>Rincian Nota Kredit #{selectedCN.creditNoteNumber}</h3>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Diterbitkan: {fmtDate(selectedCN.creditDate)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailModalOpen(false)}
                  style={{ background: 'none', border: 'none', fontSize: '20px', color: 'var(--text-muted)', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', background: 'var(--bg-subtle)', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Pelanggan" : "Customer"}</div>
                    <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{selectedCN.customer?.name || '-'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Sumber Asal</div>
                    <div style={{ fontWeight: 700 }}>
                      {detectSource(selectedCN) === 'POS' ? (locale === 'id' ? 'Auto Kasir POS' : 'POS Auto') : detectSource(selectedCN) === 'TOP' ? (locale === 'id' ? 'Faktur TOP' : 'TOP Invoice') : 'Manual'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Total Nilai Kredit" : "Total Credit Value"}</div>
                    <div style={{ fontWeight: 700, color: 'var(--color-danger)' }}>{fmtCurrency(selectedCN.totalAmount)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Sisa Saldo Belum Dipakai" : "Unused Remaining Balance"}</div>
                    <div style={{ fontWeight: 700, color: selectedCN.remainingAmount > 0 ? 'var(--color-success)' : 'var(--text-muted)' }}>
                      {fmtCurrency(selectedCN.remainingAmount)}
                    </div>
                  </div>
                </div>

                <div>
                  <h4 style={{ fontSize: '14px', marginBottom: '8px', color: 'var(--text-main)' }}>{locale === 'id' ? "Rincian Barang / Kompensasi" : "Item / Compensation Details"}</h4>
                  <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
                    <table className="data-table" style={{ margin: 0 }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'Deskripsi' : 'Description'}</th>
                          <th style={{ textAlign: 'center' }}>Qty</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                          <th style={{ textAlign: 'right' }}>Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedCN.lines && selectedCN.lines.length > 0) ? (
                          selectedCN.lines.map((l, i) => (
                            <tr key={i}>
                              <td>{l.description}</td>
                              <td style={{ textAlign: 'center' }}>{l.quantity}</td>
                              <td style={{ textAlign: 'right' }}>{fmtCurrency(l.unitPrice)}</td>
                              <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtCurrency(l.subtotal)}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td>{selectedCN.reason || (locale === 'id' ? 'Kompensasi Retur / Kredit' : 'Return / Credit Compensation')}</td>
                            <td style={{ textAlign: 'center' }}>1</td>
                            <td style={{ textAlign: 'right' }}>{fmtCurrency(selectedCN.totalAmount)}</td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtCurrency(selectedCN.totalAmount)}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {selectedCN.notes && (
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Catatan / Memo:" : "Notes / Memo:"}</div>
                    <div style={{ fontSize: '13px', background: 'var(--bg-subtle)', padding: '10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                      {selectedCN.notes}
                    </div>
                  </div>
                )}
              </div>

              <div style={{ padding: '16px 0 0', marginTop: '16px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setDetailModalOpen(false)}>
                  {t('common.close')}
                </button>
              </div>
            </div>
        )}
      </ModalPortal>

      {/* MODAL 3: APPROVE SUPERVISOR */}
      <ModalPortal isOpen={approveModalOpen && !!targetApproveCn} onClose={() => setApproveModalOpen(false)}>
        {targetApproveCn && (
          <div
            className="modal-card"
            style={{
              maxWidth: '460px',
              width: '95vw',
              padding: '24px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.35)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px', paddingBottom: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-main)' }}>Otorisasi Supervisor PIN</h3>
                <button
                  type="button"
                  onClick={() => setApproveModalOpen(false)}
                  style={{ background: 'none', border: 'none', fontSize: '20px', color: 'var(--text-muted)', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleApproveCreditNote}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                    Masukkan PIN Supervisor untuk menyetujui Nota Kredit <strong>#{targetApproveCn.creditNoteNumber}</strong> senilai{' '}
                    <strong style={{ color: 'var(--color-danger)' }}>{fmtCurrency(targetApproveCn.totalAmount)}</strong>.
                  </p>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>
                      {locale === 'id' ? "Pilih Supervisor / Otorisator *" : "Select Supervisor / Authorizer *"}
                    </label>
                    <select
                      className="form-control"
                      value={approveSupervisorUserId}
                      onChange={(e) => setApproveSupervisorUserId(e.target.value)}
                      required
                      style={{ height: '38px', width: '100%', marginBottom: '10px' }}
                    >
                      <option value="">{locale === 'id' ? "-- Pilih Supervisor yang Otorisasi --" : "-- Select Authorizing Supervisor --"}</option>
                      {supervisors.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.displayName} ({s.roles?.join(', ') || 'Supervisor'})
                        </option>
                      ))}
                    </select>

                    <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>Supervisor PIN *</label>
                    <input
                      type="password"
                      maxLength={6}
                      className="form-control"
                      placeholder={locale === 'id' ? "Masukkan 6 digit PIN" : 'Enter 6-digit PIN'}
                      value={supervisorPin}
                      onChange={(e) => setSupervisorPin(e.target.value)}
                      required
                      autoFocus
                      style={{ height: '38px', width: '100%', fontSize: '16px', letterSpacing: '4px', textAlign: 'center' }}
                    />
                  </div>
                </div>

                <div style={{ padding: '16px 0 0', marginTop: '16px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setApproveModalOpen(false)}>
                    {t('common.cancel')}
                  </button>
                  <button type="submit" className="btn btn-success" disabled={isApproving}>
                    {isApproving ? 'Memverifikasi...' : (locale === 'id' ? 'Setujui (Approve)' : 'Approve')}
                  </button>
                </div>
              </form>
            </div>
        )}
      </ModalPortal>

      {/* MODAL 4: APPLY CREDIT NOTE TO INVOICE */}
      <ModalPortal isOpen={applyModalOpen && !!targetApplyCn} onClose={() => setApplyModalOpen(false)}>
        {targetApplyCn && (
          <div
            className="modal-card"
            style={{
              maxWidth: '560px',
              width: '95vw',
              padding: '24px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.35)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px', paddingBottom: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-main)' }}>{locale === 'id' ? "Potongkan Saldo Kredit ke Faktur" : "Apply Credit Balance to Invoice"}</h3>
                <button
                  type="button"
                  onClick={() => setApplyModalOpen(false)}
                  style={{ background: 'none', border: 'none', fontSize: '20px', color: 'var(--text-muted)', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleApplyCreditNote}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ background: 'var(--bg-subtle)', padding: '12px 16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', fontSize: '13px' }}>
                    <div>{locale === 'id' ? "Pelanggan:" : "Customer:"} <strong>{targetApplyCn.customer?.name}</strong></div>
                    <div style={{ marginTop: '4px' }}>{locale === 'id' ? "Sisa Saldo Kredit CN:" : "Remaining CN Credit Balance:"} <strong style={{ color: 'var(--color-success)' }}>{fmtCurrency(targetApplyCn.remainingAmount)}</strong></div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>{locale === 'id' ? "Pilih Faktur Penjualan Terbuka (AR) *" : "Select Open Sales Invoice (AR) *"}</label>
                    {openInvoices.length === 0 ? (
                      <div style={{ color: 'var(--color-danger)', fontSize: '13px', padding: '10px', background: 'var(--color-danger-bg)', borderRadius: 'var(--radius-md)' }}>
                        {locale === 'id' ? "Pelanggan ini tidak memiliki faktur tagihan terbuka di outlet saat ini." : "This customer has no open invoices at the current outlet."}
                      </div>
                    ) : (
                      <select
                        className="form-control"
                        value={applyInvoiceId}
                        onChange={(e) => setApplyInvoiceId(e.target.value)}
                        required
                        style={{ height: '38px', width: '100%' }}
                      >
                        {openInvoices.map((inv) => (
                          <option key={inv.value} value={inv.value}>
                            {inv.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '13px', marginBottom: '6px', color: 'var(--text-main)' }}>{locale === 'id' ? "Nominal Saldo Kredit yang Digunakan *" : "Credit Balance Amount to Use *"}</label>
                    <input
                      type="number"
                      className="form-control"
                      min="1"
                      max={targetApplyCn.remainingAmount}
                      value={applyAmount}
                      onChange={(e) => setApplyAmount(Number(e.target.value) || 0)}
                      required
                      style={{ height: '38px', width: '100%' }}
                    />
                  </div>
                </div>

                <div style={{ padding: '16px 0 0', marginTop: '16px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setApplyModalOpen(false)}>
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={isApplying || openInvoices.length === 0}
                  >
                    {isApplying ? 'Memproses...' : (locale === 'id' ? 'Potongkan ke Faktur' : 'Apply to Invoice')}
                  </button>
                </div>
              </form>
            </div>
        )}
      </ModalPortal>
    </div>
  );
}
