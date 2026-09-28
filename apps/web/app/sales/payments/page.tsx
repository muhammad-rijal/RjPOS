'use client';

import React, { useEffect, useState, Suspense, useRef } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { Pagination } from '@/components/common/Pagination';
import { ModalPortal } from '@/components/common/Modal';

interface SalesPaymentItem {
  id: string;
  paymentNumber: string;
  amount: number;
  paymentDate: string;
  referenceNumber?: string;
  status: string;
  notes?: string;
  outlet?: { name: string };
  paymentMethod?: { id: string; name: string; type: string };
  cashier?: { displayName?: string };
  salesOrder?: { orderNumber: string; customer?: { name: string } };
  salesInvoice?: { invoiceNumber: string; customer?: { name: string } };
  arAllocations?: {
    id: string;
    amount: number;
    customerDebt?: { invoiceNumber: string; remainingAmount: number };
  }[];
}

interface ConsolidatedBillingItem {
  id: string;
  billingNumber: string;
  billingDate: string;
  dueDate?: string;
  totalAmount: number;
  paidAmount: number;
  status: string;
  notes?: string;
  customer?: { name: string; phone?: string };
}

interface CreditNoteItem {
  id: string;
  creditNoteNumber: string;
  creditDate: string;
  totalAmount: number;
  appliedAmount: number;
  remainingAmount: number;
  status: string;
  reason: string;
  salesInvoiceId?: string | null;
  customer?: { name: string };
}

interface CustomerDebtItem {
  id: string;
  invoiceNumber: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate?: string;
  status: string;
  salesInvoice?: { id: string; invoiceNumber: string };
}

function SalesPaymentsContent() {
  const { locale, t } = useI18n();
  const { activeOutlet } = useAuth();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<'PAYMENTS' | 'BILLINGS' | 'CREDIT_NOTES'>('PAYMENTS');
  const [payments, setPayments] = useState<SalesPaymentItem[]>([]);
  const [billings, setBillings] = useState<ConsolidatedBillingItem[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditNoteItem[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Receive AR Payment Modal
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerDebts, setCustomerDebts] = useState<CustomerDebtItem[]>([]);
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [receiveAmount, setReceiveAmount] = useState<number>(0);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [receiveNotes, setReceiveNotes] = useState('');
  const [debtsLoading, setDebtsLoading] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Consolidated Billing Modal
  const [billingModalOpen, setBillingModalOpen] = useState(false);
  const [billingCustomerId, setBillingCustomerId] = useState('');
  const [billingDueDate, setBillingDueDate] = useState('');
  const [submittingBilling, setSubmittingBilling] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    if (type === 'success') toast.success(message);
    else toast.error(message);
  };

  const latestReqIdRef = useRef(0);

  const loadData = async () => {
    const reqId = ++latestReqIdRef.current;
    try {
      setLoading(true);
      const [payRes, billRes, cnRes, custRes, pmRes] = await Promise.all([
        api.get<SalesPaymentItem[]>('/pos/payments').catch(() => []),
        api.get<ConsolidatedBillingItem[]>('/finance/consolidated-billings').catch(() => []),
        api.get<CreditNoteItem[]>('/finance/credit-notes').catch(() => []),
        api.get<any[]>('/contacts/customers').catch(() => []),
        api.get<any[]>('/company/payment-methods').catch(() => []),
      ]);

      if (reqId === latestReqIdRef.current) {
        const payList = Array.isArray(payRes) ? payRes : (payRes as any)?.data || [];
        const billList = Array.isArray(billRes) ? billRes : (billRes as any)?.data || [];
        const cnList = Array.isArray(cnRes) ? cnRes : (cnRes as any)?.data || [];
        const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.data || [];
        const pmList = Array.isArray(pmRes) ? pmRes : (pmRes as any)?.data || [];

        setPayments(payList);
        setBillings(billList);
        setCreditNotes(cnList);
        setCustomers(custList);
        setPaymentMethods(pmList);

        if (pmList.length > 0 && !paymentMethodId) {
          setPaymentMethodId(pmList[0].id);
        }
      }
    } catch (err: any) {
      if (reqId === latestReqIdRef.current) {
        console.warn('Failed loading sales payment data:', err);
      }
    } finally {
      if (reqId === latestReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, activeTab]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setReceiveModalOpen(false);
      setBillingModalOpen(false);
      setSelectedCustomerId('');
      setCustomerDebts([]);
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const loadCustomerDebts = async (customerId: string) => {
    setSelectedCustomerId(customerId);
    if (!customerId) {
      setCustomerDebts([]);
      return;
    }
    setDebtsLoading(true);
    try {
      const outletFilter = (activeOutlet && activeOutlet.id && activeOutlet.id !== 'ALL') ? `&outletId=${activeOutlet.id}` : '';
      const res = await api.get<any>(`/finance/ar/debts?customerId=${encodeURIComponent(customerId)}&status=OPEN${outletFilter}`);
      const list = Array.isArray(res) ? res : (res as any)?.data || [];
      setCustomerDebts(list);
      // Default amount to total remaining debts
      const totalRemaining = list.reduce((sum: number, d: any) => sum + (d.remainingAmount || 0), 0);
      setReceiveAmount(totalRemaining);
    } catch (err: any) {
      console.warn('Failed loading customer debts:', err);
    } finally {
      setDebtsLoading(false);
    }
  };

  const handleAllocatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showNotification('error', locale === 'id' ? 'Silakan pilih spesifik outlet pada header (bukan Semua Outlet) sebelum menerima pembayaran piutang.' : 'Please select a specific active outlet in header before receiving payments.');
      return;
    }
    if (!selectedCustomerId) {
      showNotification('error', 'Pilih pelanggan terlebih dahulu');
      return;
    }
    if (receiveAmount <= 0) {
      showNotification('error', 'Nominal pembayaran harus lebih dari Rp 0');
      return;
    }

    setSubmittingPayment(true);
    try {
      await api.post('/finance/ar/allocate-payment', {
        customerId: selectedCustomerId,
        paymentMethodId,
        totalAmount: Number(receiveAmount),
        referenceNumber,
        notes: receiveNotes || 'Pelunasan piutang pelanggan',
      });

      showNotification('success', `Pembayaran piutang sebesar ${fmtCurrency(receiveAmount)} berhasil dicatat!`);
      setReceiveModalOpen(false);
      setSelectedCustomerId('');
      setCustomerDebts([]);
      setReceiveAmount(0);
      setReferenceNumber('');
      setReceiveNotes('');
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal memproses alokasi pembayaran');
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleCreateBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billingCustomerId) {
      showNotification('error', 'Pilih pelanggan');
      return;
    }

    // Find first outlet
    const outletId = customers[0]?.organizationId || 'default';

    setSubmittingBilling(true);
    try {
      await api.post('/finance/consolidated-billings', {
        outletId,
        customerId: billingCustomerId,
        dueDate: billingDueDate || undefined,
        notes: 'Rekap tagihan bulanan seluruh faktur aktif',
      });
      showNotification('success', 'Rekap tagihan bulanan berhasil diterbitkan!');
      setBillingModalOpen(false);
      setBillingCustomerId('');
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal menerbitkan rekap tagihan bulanan');
    } finally {
      setSubmittingBilling(false);
    }
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const fmtCurrency = (v: number) => `Rp ${Number(v || 0).toLocaleString(currencyLocale)}`;
  const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'medium' }) : '-';

  const totalPaymentsReceived = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalCreditNoteBalance = creditNotes.reduce((s, c) => s + Number(c.remainingAmount || 0), 0);

  const filteredPayments = payments.filter((p) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      p.paymentNumber.toLowerCase().includes(q) ||
      p.paymentMethod?.name?.toLowerCase().includes(q) ||
      p.salesInvoice?.customer?.name?.toLowerCase().includes(q) ||
      p.salesOrder?.customer?.name?.toLowerCase().includes(q)
    );
  });

  const paginatedPayments = filteredPayments.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <span>{t('nav.salesOperations')}</span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{t('sales.paymentsTitle')}</span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '6px' }}>{t('sales.paymentsTitle')}</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
            {t('sales.paymentsSubtitle')}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setBillingModalOpen(true)}>
            {t('sales.createMonthlyBilling')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setReceiveModalOpen(true)}>
            {t('sales.receivePayment')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {t('sales.kpiTotalPayments')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--color-success)' }}>{fmtCurrency(totalPaymentsReceived)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('sales.kpiTotalPaymentsDesc')}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {t('sales.kpiBillingStatements')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--brand-ocean)' }}>{billings.length} {locale === 'id' ? 'Rekap' : 'Summaries'}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('sales.kpiBillingStatementsDesc')}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {t('sales.remainingBalance')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--color-warning)' }}>{fmtCurrency(totalCreditNoteBalance)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{locale === 'id' ? 'Dapat dipotongkan ke faktur' : 'Can be applied to invoices'}</div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'PAYMENTS' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('PAYMENTS')}
        >
          💵 {locale === 'id' ? 'Riwayat Pembayaran' : 'Payment History'} ({payments.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'BILLINGS' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('BILLINGS')}
        >
          🗓️ {locale === 'id' ? 'Rekap Tagihan Bulanan' : 'Monthly Statements'} ({billings.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'CREDIT_NOTES' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('CREDIT_NOTES')}
        >
          🎫 {locale === 'id' ? 'Saldo Nota Kredit' : 'Credit Notes'} ({creditNotes.length})
        </button>
      </div>

      {/* Tab 1: Payments */}
      {activeTab === 'PAYMENTS' && (
        <div className="card">
          <div style={{ padding: '16px', borderBottom: '1px solid var(--border-subtle)' }}>
            <input
              type="text"
              className="form-control"
              placeholder={locale === 'id' ? 'Cari bukti bayar, pelanggan, metode...' : 'Search receipt no, customer, method...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: '350px' }}
            />
          </div>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('sales.paymentNumber')}</th>
                  <th>{t('sales.paymentDate')}</th>
                  <th>{t('sales.customer')}</th>
                  <th>{locale === 'id' ? 'Faktur / Order Terkait' : 'Related Invoice / Order'}</th>
                  <th>{t('sales.paymentMethod')}</th>
                  <th>{t('sales.referenceNumber')}</th>
                  <th style={{ textAlign: 'right' }}>{t('common.total')}</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      {t('common.loading')}
                    </td>
                  </tr>
                ) : filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      {t('sales.noPayments')}
                    </td>
                  </tr>
                ) : (
                  paginatedPayments.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <strong style={{ fontFamily: 'var(--font-mono)' }}>{p.paymentNumber}</strong>
                      </td>
                      <td>{fmtDate(p.paymentDate)}</td>
                      <td>
                        <strong>{p.salesInvoice?.customer?.name || p.salesOrder?.customer?.name || 'Pelanggan Umum'}</strong>
                      </td>
                      <td>
                        {p.salesInvoice?.invoiceNumber ? (
                          <span style={{ fontFamily: 'var(--font-mono)' }}>{p.salesInvoice.invoiceNumber}</span>
                        ) : p.salesOrder?.orderNumber ? (
                          <span style={{ fontFamily: 'var(--font-mono)' }}>{p.salesOrder.orderNumber}</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>Alokasi Piutang AR</span>
                        )}
                      </td>
                      <td>
                        <span className="badge badge-neutral">{p.paymentMethod?.name || 'Cash'}</span>
                      </td>
                      <td>{p.referenceNumber || '-'}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--color-success)' }}>
                        {fmtCurrency(p.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={currentPage}
            totalItems={filteredPayments.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="pembayaran"
          />
        </div>
      )}

      {/* Tab 2: Consolidated Billings */}
      {activeTab === 'BILLINGS' && (
        <div className="card">
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{locale === 'id' ? 'No. Rekap Tagihan' : 'Statement Batch No.'}</th>
                  <th>{locale === 'id' ? 'Tanggal Rekap' : 'Statement Date'}</th>
                  <th>{locale === 'id' ? 'Jatuh Tempo' : 'Due Date'}</th>
                  <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                  <th>{locale === 'id' ? 'Status' : 'Status'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tagihan' : 'Total Amount'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Terbayar' : 'Amount Paid'}</th>
                </tr>
              </thead>
              <tbody>
                {billings.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      Belum ada rekap tagihan bulanan diterbitkan.
                    </td>
                  </tr>
                ) : (
                  billings.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <strong style={{ fontFamily: 'var(--font-mono)' }}>{b.billingNumber}</strong>
                      </td>
                      <td>{fmtDate(b.billingDate)}</td>
                      <td>{fmtDate(b.dueDate)}</td>
                      <td><strong>{b.customer?.name || '-'}</strong></td>
                      <td>
                        <span className={`badge ${b.status === 'PAID' ? 'badge-success' : 'badge-warning'}`}>
                          {b.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                        {fmtCurrency(b.totalAmount)}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', color: 'var(--color-success)' }}>
                        {fmtCurrency(b.paidAmount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Credit Notes */}
      {activeTab === 'CREDIT_NOTES' && (
        <div className="card">
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'var(--bg-secondary)', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <strong style={{ fontSize: '14px' }}>Histori Audit Nota Kredit (Retur Penjualan)</strong>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Pencatatan uang keluar dari pengembalian dana retur penjualan.</div>
            </div>
            <Link href="/sales/credit-notes" className="btn btn-primary btn-sm">
              🎫 Kelola Nota Kredit Penjualan →
            </Link>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{locale === 'id' ? 'No. Nota Kredit' : 'Credit Note No.'}</th>
                  <th>{locale === 'id' ? 'Tanggal Retur' : 'Return Date'}</th>
                  <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                  <th>{locale === 'id' ? 'Sumber' : 'Source'}</th>
                  <th>{locale === 'id' ? 'Alasan Retur' : 'Return Reason'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nominal Refund (Uang Keluar)' : 'Refund Amount (Cash Out)'}</th>
                </tr>
              </thead>
              <tbody>
                {creditNotes.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      Belum ada Nota Kredit retur yang diterbitkan.
                    </td>
                  </tr>
                ) : (
                  creditNotes.map((cn) => (
                    <tr key={cn.id}>
                      <td>
                        <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-danger)' }}>{cn.creditNoteNumber}</strong>
                      </td>
                      <td>{fmtDate(cn.creditDate)}</td>
                      <td><strong>{cn.customer?.name || '-'}</strong></td>
                      <td>
                        {!cn.salesInvoiceId ? (
                          <span className="badge badge-warning" style={{ fontSize: '11px' }}>🛒 Kasir POS</span>
                        ) : (
                          <span className="badge badge-info" style={{ fontSize: '11px' }}>📄 Faktur TOP</span>
                        )}
                      </td>
                      <td>{cn.reason}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--color-danger)' }}>
                        {fmtCurrency(cn.totalAmount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Receive Payment Modal */}
      <ModalPortal isOpen={receiveModalOpen} onClose={() => setReceiveModalOpen(false)}>
        {receiveModalOpen && (
          <div className="card" style={{ maxWidth: '680px', width: '96vw', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)', margin: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700 }}>💳 Terima Pembayaran Piutang (AR)</h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  Alokasikan penerimaan kas/bank untuk melunasi saldo piutang faktur pelanggan secara otomatis (FIFO).
                </p>
              </div>
              <button className="btn btn-ghost" onClick={() => setReceiveModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleAllocatePayment} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                  Pilih Pelanggan <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <select
                  className="form-control"
                  value={selectedCustomerId}
                  onChange={(e) => loadCustomerDebts(e.target.value)}
                  required
                >
                  <option value="">-- Pilih Pelanggan dengan Piutang --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Outstanding Debts Breakdown */}
              {selectedCustomerId && (
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Daftar Faktur Belum Lunas:
                  </label>
                  {debtsLoading ? (
                    <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)' }}>Memuat tagihan...</div>
                  ) : customerDebts.length === 0 ? (
                    <div style={{ padding: '16px', textAlign: 'center', color: 'var(--color-success)', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px' }}>
                      🎉 Pelanggan ini tidak memiliki piutang yang tertunggak.
                    </div>
                  ) : (
                    <div style={{ border: '1px solid var(--border-color)', borderRadius: '6px', overflow: 'hidden' }}>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>{locale === 'id' ? 'No. Faktur' : 'Invoice No.'}</th>
                            <th>{locale === 'id' ? 'Jatuh Tempo' : 'Due Date'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tagihan' : 'Total Amount'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Piutang' : 'Outstanding'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {customerDebts.map((d) => (
                            <tr key={d.id}>
                              <td style={{ fontFamily: 'var(--font-mono)' }}>{d.invoiceNumber}</td>
                              <td>{fmtDate(d.dueDate)}</td>
                              <td style={{ textAlign: 'right' }}>{fmtCurrency(d.totalAmount)}</td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-warning)' }}>
                                {fmtCurrency(d.remainingAmount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                    Metode Pembayaran <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <select
                    className="form-control"
                    value={paymentMethodId}
                    onChange={(e) => setPaymentMethodId(e.target.value)}
                    required
                  >
                    {paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>{pm.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                    Nominal Pembayaran (Rp) <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    min={1}
                    value={receiveAmount}
                    onChange={(e) => setReceiveAmount(Number(e.target.value) || 0)}
                    required
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                  No. Bukti Transfer / Referensi Bank
                </label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Contoh: TRF-BCA-987214"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setReceiveModalOpen(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={submittingPayment || customerDebts.length === 0}>
                  {submittingPayment ? 'Memproses...' : '💾 Simpan & Alokasikan Pembayaran'}
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalPortal>

      {/* Consolidated Billing Modal */}
      <ModalPortal isOpen={billingModalOpen} onClose={() => setBillingModalOpen(false)}>
        {billingModalOpen && (
          <div className="card" style={{ maxWidth: '520px', width: '96vw', padding: '24px', boxShadow: 'var(--shadow-xl)', margin: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '18px', fontWeight: 700 }}>🗓️ Buat Rekap Tagihan Bulanan</h3>
              <button className="btn btn-ghost" onClick={() => setBillingModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleCreateBilling} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                  Pilih Pelanggan <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <select
                  className="form-control"
                  value={billingCustomerId}
                  onChange={(e) => setBillingCustomerId(e.target.value)}
                  required
                >
                  <option value="">-- Pilih Pelanggan --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                  Tanggal Jatuh Tempo Pembayaran Rekap
                </label>
                <input
                  type="date"
                  className="form-control"
                  value={billingDueDate}
                  onChange={(e) => setBillingDueDate(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setBillingModalOpen(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={submittingBilling}>
                  {submittingBilling ? 'Menerbitkan...' : 'Terbitkan Rekap Bulanan'}
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}

export default function SalesPaymentsPage() {
  return (
    <Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-muted)' }}>Memuat Pembayaran Penjualan...</div>}>
      <SalesPaymentsContent />
    </Suspense>
  );
}
