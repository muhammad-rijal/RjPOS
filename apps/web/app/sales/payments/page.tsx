'use client';

import React, { useEffect, useState, Suspense, useRef } from 'react';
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
  const [activeTab, setActiveTab] = useState<'PAYMENTS' | 'BILLINGS'>('PAYMENTS');
  const [payments, setPayments] = useState<SalesPaymentItem[]>([]);
  const [billings, setBillings] = useState<ConsolidatedBillingItem[]>([]);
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

  // Void Payment Modal State
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [paymentToVoid, setPaymentToVoid] = useState<SalesPaymentItem | null>(null);
  const [voidSupervisorPin, setVoidSupervisorPin] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [submittingVoid, setSubmittingVoid] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    if (type === 'success') toast.success(message);
    else toast.error(message);
  };

  const handleOpenVoidModal = (payment: SalesPaymentItem) => {
    if (payment.status === 'VOIDED') {
      showNotification('error', 'Pembayaran ini sudah berstatus VOIDED (Dibatalkan)');
      return;
    }
    setPaymentToVoid(payment);
    setVoidSupervisorPin('');
    setVoidReason('');
    setVoidModalOpen(true);
  };

  const handleVoidPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentToVoid) return;
    if (!voidSupervisorPin.trim() || !voidReason.trim()) {
      showNotification('error', 'PIN Supervisor dan Alasan Batal Bayar wajib diisi');
      return;
    }

    setSubmittingVoid(true);
    try {
      await api.post(`/pos/payments/${paymentToVoid.id}/void`, {
        supervisorPin: voidSupervisorPin,
        reason: voidReason,
      });
      showNotification('success', `Pembayaran #${paymentToVoid.paymentNumber} berhasil dibatalkan (VOID). Tagihan faktur telah dipulihkan.`);
      setVoidModalOpen(false);
      setPaymentToVoid(null);
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal membatalkan pembayaran');
    } finally {
      setSubmittingVoid(false);
    }
  };


  const latestReqIdRef = useRef(0);

  const loadData = async () => {
    const reqId = ++latestReqIdRef.current;
    try {
      setLoading(true);
      const [payRes, billRes, custRes, pmRes] = await Promise.all([
        api.get<SalesPaymentItem[]>('/pos/payments').catch(() => []),
        api.get<ConsolidatedBillingItem[]>('/finance/consolidated-billings').catch(() => []),
        api.get<any[]>('/contacts/customers').catch(() => []),
        api.get<any[]>('/company/payment-methods').catch(() => []),
      ]);

      if (reqId === latestReqIdRef.current) {
        const payList = Array.isArray(payRes) ? payRes : (payRes as any)?.data || [];
        const billList = Array.isArray(billRes) ? billRes : (billRes as any)?.data || [];
        const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.data || [];
        const pmList = Array.isArray(pmRes) ? pmRes : (pmRes as any)?.data || [];

        setPayments(payList);
        setBillings(billList);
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

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const fmtCurrency = (v: number) => `Rp ${Number(v || 0).toLocaleString(currencyLocale)}`;
  const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'medium' }) : '-';

  const totalPaymentsReceived = payments.reduce((s, p) => s + Number(p.amount || 0), 0);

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

  const filteredBillings = billings.filter((b) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      b.billingNumber.toLowerCase().includes(q) ||
      b.customer?.name?.toLowerCase().includes(q) ||
      b.status.toLowerCase().includes(q)
    );
  });

  const paginatedBillings = filteredBillings.slice((currentPage - 1) * pageSize, currentPage * pageSize);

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
          <button type="button" className="btn btn-primary" onClick={() => setReceiveModalOpen(true)}>
            {t('sales.receivePayment')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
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
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--brand-ocean)' }}>{billings.length} {locale === 'id' ? 'Rekap' : 'Statements'}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('sales.kpiBillingStatementsDesc')}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {locale === 'id' ? 'METODE PEMBAYARAN AKTIF' : 'PAYMENT METHODS'}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--brand-ocean)' }}>
            {paymentMethods.length} {locale === 'id' ? 'Metode' : 'Methods'}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {locale === 'id' ? 'Kas, Bank Transfer, QRIS, dsb.' : 'Cash, Bank Transfer, QRIS, etc.'}
          </div>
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
          🗓️ {locale === 'id' ? 'Rekap Tagihan Piutang' : 'Statements'} ({billings.length})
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
                  <th>{locale === 'id' ? 'Status' : 'Status'}</th>
                  <th style={{ textAlign: 'right' }}>{t('common.total')}</th>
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
                ) : filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      {t('sales.noPayments')}
                    </td>
                  </tr>
                ) : (
                  paginatedPayments.map((p) => (
                    <tr key={p.id} style={{ opacity: p.status === 'VOIDED' ? 0.6 : 1 }}>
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
                      <td>
                        {p.status === 'VOIDED' ? (
                          <span className="badge badge-danger">VOIDED</span>
                        ) : (
                          <span className="badge badge-success">SUKSES</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: p.status === 'VOIDED' ? 'var(--text-muted)' : 'var(--color-success)', textDecoration: p.status === 'VOIDED' ? 'line-through' : 'none' }}>
                        {fmtCurrency(p.amount)}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {p.status !== 'VOIDED' ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--color-danger)', fontSize: '12px' }}
                            title="Batal Bayar (Void Payment)"
                            onClick={() => handleOpenVoidModal(p)}
                          >
                            ❌ Batal Bayar
                          </button>
                        ) : (
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Dibatalkan</span>
                        )}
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
          <div style={{ padding: '16px', borderBottom: '1px solid var(--border-subtle)' }}>
            <input
              type="text"
              className="form-control"
              placeholder={locale === 'id' ? 'Cari nomor rekap, pelanggan, status...' : 'Search statement no, customer, status...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: '350px' }}
            />
          </div>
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
                {loading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      {t('common.loading')}
                    </td>
                  </tr>
                ) : filteredBillings.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                      Belum ada rekap tagihan bulanan ditemukan.
                    </td>
                  </tr>
                ) : (
                  paginatedBillings.map((b) => (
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

          <Pagination
            currentPage={currentPage}
            totalItems={filteredBillings.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel={locale === 'id' ? 'rekap tagihan' : 'statements'}
          />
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

      {/* Modal Batal Bayar (Void Payment) */}
      <ModalPortal isOpen={voidModalOpen} onClose={() => setVoidModalOpen(false)}>
        <div className="card modal-card" style={{ maxWidth: '500px', width: '100%', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--color-danger)' }}>
              ❌ Otorisasi Batal Bayar (Void Payment)
            </h3>
            <button className="btn btn-ghost" onClick={() => setVoidModalOpen(false)}>✕</button>
          </div>

          {paymentToVoid && (
            <form onSubmit={handleVoidPaymentSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px', padding: '12px', fontSize: '13px' }}>
                <div style={{ fontWeight: 700, color: 'var(--color-danger)', marginBottom: '4px' }}>
                  Bukti Pembayaran #{paymentToVoid.paymentNumber}
                </div>
                <div>Pelanggan: <strong>{paymentToVoid.salesInvoice?.customer?.name || paymentToVoid.salesOrder?.customer?.name || 'Pelanggan Umum'}</strong></div>
                <div>Nominal: <strong>{fmtCurrency(paymentToVoid.amount)}</strong> ({paymentToVoid.paymentMethod?.name || 'Cash'})</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
                  ⚠️ Pembatalan pembayaran akan membatalkan penerimaan uang dan mengembalikan sisa saldo tagihan piutang faktur terkait.
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Alasan Pembatalan Pembayaran <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <textarea
                  className="form-control"
                  rows={2}
                  required
                  placeholder="Contoh: Salah input nominal, pembayaran ganda, transfer dibatalkan bank..."
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  PIN Otorisasi Supervisor <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <input
                  type="password"
                  className="form-control"
                  required
                  placeholder="Masukkan 6 digit PIN Supervisor..."
                  value={voidSupervisorPin}
                  onChange={(e) => setVoidSupervisorPin(e.target.value)}
                  maxLength={10}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setVoidModalOpen(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-danger" disabled={submittingVoid}>
                  {submittingVoid ? 'Memproses...' : 'Konfirmasi Batal Bayar (VOID)'}
                </button>
              </div>
            </form>
          )}
        </div>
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
