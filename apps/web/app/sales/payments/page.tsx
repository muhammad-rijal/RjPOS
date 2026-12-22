'use client';

import React, { useEffect, useState, Suspense, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { Pagination } from '@/components/common/Pagination';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { StatCard } from '@/components/common/StatCard';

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
  salesOrder?: {
    id?: string;
    orderNumber: string;
    totalAmount?: number;
    paidAmount?: number;
    status?: string;
    customer?: { name: string; phone?: string };
    returns?: {
      id: string;
      returnNumber: string;
      createdAt: string;
      reason?: string;
      refundAmount?: number;
      lines?: {
        id: string;
        quantity: number;
        unitPrice: number;
        subtotal: number;
        product?: { name: string; sku: string };
      }[];
    }[];
  };
  salesInvoice?: {
    id?: string;
    invoiceNumber: string;
    totalAmount?: number;
    paidAmount?: number;
    status?: string;
    customer?: { name: string; phone?: string };
    returns?: {
      id: string;
      returnNumber: string;
      createdAt: string;
      reason?: string;
      refundAmount?: number;
      lines?: {
        id: string;
        quantity: number;
        unitPrice: number;
        subtotal: number;
        product?: { name: string; sku: string };
      }[];
    }[];
  };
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
  salesInvoice?: { id: string; invoiceNumber: string; totalAmount?: number };
}

function SalesPaymentsContent() {
  const searchParams = useSearchParams();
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

  // Detail Payment Modal State
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedPaymentDetail, setSelectedPaymentDetail] = useState<SalesPaymentItem | null>(null);

  // Receive AR Payment Modal
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerDebts, setCustomerDebts] = useState<CustomerDebtItem[]>([]);
  const [debtAllocations, setDebtAllocations] = useState<Record<string, { selected: boolean; amount: number }>>({});
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [receiveAmount, setReceiveAmount] = useState<number>(0);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [receiveNotes, setReceiveNotes] = useState('');
  const [debtsLoading, setDebtsLoading] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Supervisor list for PIN authorization
  const [supervisors, setSupervisors] = useState<any[]>([]);

  // Void Payment Modal State
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [paymentToVoid, setPaymentToVoid] = useState<SalesPaymentItem | null>(null);
  const [voidSupervisorPin, setVoidSupervisorPin] = useState('');
  const [voidSupervisorUserId, setVoidSupervisorUserId] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [submittingVoid, setSubmittingVoid] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    if (type === 'success') toast.success(message);
    else toast.error(message);
  };

  const handleOpenVoidModal = (payment: SalesPaymentItem) => {
    if (payment.status === 'VOIDED') {
      showNotification('error', (locale === 'id' ? 'Pembayaran ini sudah berstatus VOIDED (Dibatalkan)' : 'This payment is already VOIDED'));
      return;
    }
    setPaymentToVoid(payment);
    setVoidSupervisorPin('');
    setVoidSupervisorUserId('');
    setVoidReason('');
    setVoidModalOpen(true);
  };

  const handleVoidPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentToVoid) return;
    // ANM-43: PIN hanya diminta bila kebijakan Batal Faktur/Batal Bayar TOP mewajibkan (diputuskan server).
    if (!voidReason.trim()) {
      showNotification('error', (locale === 'id' ? 'Alasan Batal Bayar wajib diisi' : 'Payment Cancellation Reason is required'));
      return;
    }
    // ANM-51: memilih supervisor opsional; server mencocokkan PIN ke approver sah (supervisorUserId hanya mempersempit).

    setSubmittingVoid(true);
    try {
      await api.post(`/pos/payments/${paymentToVoid.id}/void`, {
        supervisorPin: voidSupervisorPin.trim() || undefined,
        supervisorUserId: voidSupervisorUserId || undefined,
        reason: voidReason,
      });
      showNotification('success', (locale === 'id' ? `Pembayaran #${paymentToVoid.paymentNumber} berhasil dibatalkan (VOID). Tagihan faktur telah dipulihkan.` : `Payment #${paymentToVoid.paymentNumber} voided (VOID). Invoice balance restored.`));
      setVoidModalOpen(false);
      setPaymentToVoid(null);
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal membatalkan pembayaran' : 'Failed to cancel payment'));
    } finally {
      setSubmittingVoid(false);
    }
  };

  const handleOpenDetail = (payment: SalesPaymentItem) => {
    setSelectedPaymentDetail(payment);
    setDetailModalOpen(true);
  };

  const latestReqIdRef = useRef(0);

  const loadData = async () => {
    const reqId = ++latestReqIdRef.current;
    try {
      setLoading(true);
      const [payRes, billRes, custRes, pmRes, supRes] = await Promise.all([
        api.get<SalesPaymentItem[]>('/pos/payments').catch(() => []),
        api.get<ConsolidatedBillingItem[]>('/finance/consolidated-billings').catch(() => []),
        api.get<any[]>('/contacts/customers').catch(() => []),
        api.get<any[]>('/company/payment-methods').catch(() => []),
        api.get<any[]>('/company/supervisors').catch(() => []),
      ]);

      if (reqId === latestReqIdRef.current) {
        const payList = Array.isArray(payRes) ? payRes : (payRes as any)?.data || [];
        const billList = Array.isArray(billRes) ? billRes : (billRes as any)?.data || [];
        const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.data || [];
        const pmList = Array.isArray(pmRes) ? pmRes : (pmRes as any)?.data || [];
        const supList = Array.isArray(supRes) ? supRes : (supRes as any)?.data || [];

        setPayments(payList);
        setBillings(billList);
        setCustomers(custList);
        setPaymentMethods(pmList);
        setSupervisors(supList);

        if (pmList.length > 0 && !paymentMethodId) {
          setPaymentMethodId(pmList[0].id);
        }

        // Handle URL search parameters if arriving from another page
        const paramCustomerId = searchParams?.get('customerId');
        const paramInvoiceId = searchParams?.get('invoiceId');
        if (paramCustomerId) {
          setSelectedCustomerId(paramCustomerId);
          setReceiveModalOpen(true);
          loadCustomerDebts(paramCustomerId, paramInvoiceId || undefined);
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
      setDebtAllocations({});
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const loadCustomerDebts = async (customerId: string, targetInvoiceId?: string) => {
    setSelectedCustomerId(customerId);
    if (!customerId) {
      setCustomerDebts([]);
      setDebtAllocations({});
      setReceiveAmount(0);
      return;
    }
    setDebtsLoading(true);
    try {
      const outletFilter = (activeOutlet && activeOutlet.id && activeOutlet.id !== 'ALL') ? `&outletId=${activeOutlet.id}` : '';
      const res = await api.get<any>(`/finance/ar/debts?customerId=${encodeURIComponent(customerId)}&status=OPEN${outletFilter}`);
      const list: CustomerDebtItem[] = Array.isArray(res) ? res : (res as any)?.data || [];
      setCustomerDebts(list);

      // Initialize allocations for debts
      const initAlloc: Record<string, { selected: boolean; amount: number }> = {};
      let total = 0;
      list.forEach((d) => {
        const isTarget = targetInvoiceId ? (d.id === targetInvoiceId || d.salesInvoice?.id === targetInvoiceId) : true;
        initAlloc[d.id] = {
          selected: isTarget,
          amount: isTarget ? Number(d.remainingAmount || 0) : 0,
        };
        if (isTarget) {
          total += Number(d.remainingAmount || 0);
        }
      });
      setDebtAllocations(initAlloc);
      setReceiveAmount(total);
    } catch (err: any) {
      console.warn('Failed loading customer debts:', err);
    } finally {
      setDebtsLoading(false);
    }
  };

  const handleToggleDebt = (debtId: string, remainingAmount: number) => {
    setDebtAllocations((prev) => {
      const current = prev[debtId] || { selected: false, amount: 0 };
      const nextSelected = !current.selected;
      const nextAmount = nextSelected ? remainingAmount : 0;
      const next = { ...prev, [debtId]: { selected: nextSelected, amount: nextAmount } };
      
      const newTotal = Object.values(next).reduce((sum, item) => sum + (item.selected ? item.amount : 0), 0);
      setReceiveAmount(newTotal);
      return next;
    });
  };

  const handleAllocationAmountChange = (debtId: string, value: number, remainingAmount: number) => {
    const clamped = Math.max(0, Math.min(value, remainingAmount));
    setDebtAllocations((prev) => {
      const next = {
        ...prev,
        [debtId]: {
          selected: clamped > 0,
          amount: clamped,
        },
      };
      const newTotal = Object.values(next).reduce((sum, item) => sum + (item.selected ? item.amount : 0), 0);
      setReceiveAmount(newTotal);
      return next;
    });
  };

  const handleSelectAllDebts = (selectAll: boolean) => {
    const next: Record<string, { selected: boolean; amount: number }> = {};
    let total = 0;
    customerDebts.forEach((d) => {
      next[d.id] = {
        selected: selectAll,
        amount: selectAll ? Number(d.remainingAmount || 0) : 0,
      };
      if (selectAll) {
        total += Number(d.remainingAmount || 0);
      }
    });
    setDebtAllocations(next);
    setReceiveAmount(total);
  };

  const handleAllocatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showNotification('error', locale === 'id' ? 'Silakan pilih spesifik outlet pada header (bukan Semua Outlet) sebelum menerima pembayaran piutang.' : 'Please select a specific active outlet in header before receiving payments.');
      return;
    }
    if (!selectedCustomerId) {
      showNotification('error', (locale === 'id' ? 'Pilih pelanggan terlebih dahulu' : 'Select a customer first'));
      return;
    }

    const selectedAllocations = Object.entries(debtAllocations)
      .filter(([_, item]) => item.selected && item.amount > 0)
      .map(([debtId, item]) => ({
        invoiceId: debtId,
        amount: Number(item.amount),
      }));

    if (selectedAllocations.length === 0 || receiveAmount <= 0) {
      showNotification('error', (locale === 'id' ? 'Pilih minimal satu faktur yang akan dibayar dan masukkan nominal pembayaran' : 'Select at least one invoice to pay and enter the payment amount'));
      return;
    }

    setSubmittingPayment(true);
    try {
      await api.post('/finance/ar/allocate-payment', {
        customerId: selectedCustomerId,
        paymentMethodId,
        totalAmount: Number(receiveAmount),
        referenceNumber,
        notes: receiveNotes || 'Pelunasan piutang faktur pelanggan',
        allocations: selectedAllocations,
      });

      showNotification('success', (locale === 'id' ? `Pembayaran piutang sebesar ${fmtCurrency(receiveAmount)} berhasil dialokasikan ke faktur terpilih!` : `Receivable payment of ${fmtCurrency(receiveAmount)} allocated to the selected invoices!`));
      setReceiveModalOpen(false);
      setSelectedCustomerId('');
      setCustomerDebts([]);
      setDebtAllocations({});
      setReceiveAmount(0);
      setReferenceNumber('');
      setReceiveNotes('');
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memproses alokasi pembayaran' : 'Failed to process payment allocation'));
    } finally {
      setSubmittingPayment(false);
    }
  };

  const fmtCurrency = (v: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    })
      .format(Number(v || 0))
      .replace(/\u00a0/g, ' ');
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
        <StatCard
          label={<>{t('sales.kpiTotalPayments')}</>}
          value={<>{fmtCurrency(totalPaymentsReceived)}</>}
          hint={<>{t('sales.kpiTotalPaymentsDesc')}</>}
        />
        <StatCard
          label={<>{t('sales.kpiBillingStatements')}</>}
          value={<>{billings.length} {locale === 'id' ? 'Rekap' : 'Statements'}</>}
          hint={<>{t('sales.kpiBillingStatementsDesc')}</>}
        />
        <StatCard
          label={<>{locale === 'id' ? 'METODE PEMBAYARAN AKTIF' : 'PAYMENT METHODS'}</>}
          value={<>{paymentMethods.length} {locale === 'id' ? 'Metode' : 'Methods'}</>}
          hint={<>{locale === 'id' ? 'Kas, Bank Transfer, QRIS, dsb.' : 'Cash, Bank Transfer, QRIS, etc.'}</>}
        />
      </div>

      {/* Tab Navigation */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'PAYMENTS' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('PAYMENTS')}
        >
          {locale === 'id' ? 'Riwayat Pembayaran' : 'Payment History'} ({payments.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'BILLINGS' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setActiveTab('BILLINGS')}
        >
          {locale === 'id' ? 'Rekap Tagihan Piutang' : 'Statements'} ({billings.length})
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
                  paginatedPayments.map((p) => {
                    const isVoided = p.status === 'VOIDED';

                    return (
                      <tr
                        key={p.id}
                        style={{ opacity: isVoided ? 0.6 : 1, cursor: 'pointer' }}
                        onClick={() => handleOpenDetail(p)}
                      >
                        <td>
                          <strong style={{ fontFamily: 'var(--font-mono)', color: isVoided ? 'var(--text-muted)' : 'var(--brand-ocean)' }}>
                            {p.paymentNumber}
                          </strong>
                          {p.notes && (
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', maxWidth: '220px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {p.notes}
                            </div>
                          )}
                        </td>
                        <td>{fmtDate(p.paymentDate)}</td>
                        <td>
                          <strong>{p.salesInvoice?.customer?.name || p.salesOrder?.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong>
                        </td>
                        <td>
                          {p.salesInvoice?.invoiceNumber ? (
                            <span style={{ fontFamily: 'var(--font-mono)' }}>{p.salesInvoice.invoiceNumber}</span>
                          ) : p.salesOrder?.orderNumber ? (
                            <span style={{ fontFamily: 'var(--font-mono)' }}>{p.salesOrder.orderNumber}</span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Alokasi Piutang AR" : "AR Receivable Allocation"}</span>
                          )}
                        </td>
                        <td>
                          <span className="badge badge-neutral">{p.paymentMethod?.name || 'Cash'}</span>
                        </td>
                        <td>{p.referenceNumber || '-'}</td>
                        <td>
                          {isVoided ? (
                            <span className="badge badge-danger">VOIDED</span>
                          ) : (
                            <span className="badge badge-success">SUKSES</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: isVoided ? 'var(--text-muted)' : 'var(--color-success)', textDecoration: isVoided ? 'line-through' : 'none' }}>
                          {fmtCurrency(p.amount)}
                        </td>
                        <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'flex', gap: '4px', justifyContent: 'center', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: '12px' }}
                              title={locale === 'id' ? "Lihat Detail Pembayaran" : "View Payment Details"}
                              onClick={() => handleOpenDetail(p)}
                            >
                              Detail
                            </button>
                            {!isVoided && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ color: 'var(--color-danger)', fontSize: '12px' }}
                                title={locale === 'id' ? "Batal Bayar (Void Payment)" : "Void Payment"}
                                onClick={() => handleOpenVoidModal(p)}
                              >
                                {locale === 'id' ? "Batal Bayar" : "Void Payment"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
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
            itemLabel={locale === 'id' ? 'pembayaran' : 'payments'}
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
                      {locale === 'id' ? "Belum ada rekap tagihan bulanan ditemukan." : "No monthly billing statements found yet."}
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
          <div className="card" style={{ maxWidth: '850px', width: '96vw', maxHeight: '92vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)', margin: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700 }}>{locale === 'id' ? "Terima Pembayaran Piutang (AR Payment)" : "Receive Receivable Payment (AR Payment)"}</h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? "Pilih faktur pelanggan yang akan dibayar dan tentukan alokasi pembayaran untuk setiap faktur (mirip pembayaran Bill/PO)." : "Select the customer invoices to pay and set the payment allocation for each invoice (similar to Bill/PO payment)."}
                </p>
              </div>
              <button className="btn btn-ghost" onClick={() => setReceiveModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleAllocatePayment} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {locale === 'id' ? 'Pilih Pelanggan TOP / Kredit' : 'Select TOP / Credit Customer'} <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <SearchableSelect
                  options={customers
                    .filter((c) => c.allowTop)
                    .map((c) => ({
                      value: c.id,
                      label: `${c.name} (${c.code || 'NO-CODE'})`,
                      subLabel: c.phone ? `Telp: ${c.phone}` : undefined,
                      badge: c.paymentTerm ? c.paymentTerm.name : 'Credit/TOP',
                      badgeColor: 'var(--brand-ocean)',
                    }))}
                  value={selectedCustomerId}
                  onChange={(val) => loadCustomerDebts(val)}
                  placeholder={locale === 'id' ? "-- Pilih Pelanggan (Hanya Pelanggan TOP) --" : "-- Select Customer (TOP Customers Only) --"}
                  searchPlaceholder={locale === 'id' ? "Ketik nama atau kode pelanggan..." : 'Type customer name or code...'}
                  required
                />
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {(locale === 'id' ? "Hanya menampilkan pelanggan yang memiliki izin fasilitas kredit/TOP (Allow Credit / TOP = Aktif)." : "Only shows customers with credit/TOP facility enabled (Allow Credit / TOP = Active).")}
                </div>
              </div>

              {/* Outstanding Debts Breakdown & Selection */}
              {selectedCustomerId && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <label style={{ fontSize: '13px', fontWeight: 600 }}>
                      Daftar Faktur Belum Lunas ({customerDebts.length} Faktur):
                    </label>
                    {customerDebts.length > 0 && (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="btn btn-xs btn-ghost"
                          onClick={() => handleSelectAllDebts(true)}
                          style={{ fontSize: '11px' }}
                        >
                          {locale === 'id' ? "✓ Pilih & Lunasi Semua" : "✓ Select & Settle All"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-ghost"
                          onClick={() => handleSelectAllDebts(false)}
                          style={{ fontSize: '11px', color: 'var(--color-danger)' }}
                        >
                          ✕ Kosongkan Pilihan
                        </button>
                      </div>
                    )}
                  </div>

                  {debtsLoading ? (
                    <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', border: '1px dashed var(--border-color)', borderRadius: '6px' }}>
                      {locale === 'id' ? "Memuat daftar faktur tagihan pelanggan..." : "Loading customer invoices..."}
                    </div>
                  ) : customerDebts.length === 0 ? (
                    <div style={{ padding: '20px', textAlign: 'center', color: 'var(--color-success)', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                      {locale === 'id' ? "Pelanggan ini tidak memiliki piutang terbuka atau semua faktur di outlet aktif telah lunas." : "This customer has no open receivables, or all invoices at the active outlet are paid."}
                    </div>
                  ) : (
                    <div style={{ border: '1px solid var(--border-color)', borderRadius: '8px', overflow: 'hidden', backgroundColor: 'var(--bg-card)' }}>
                      <table className="data-table" style={{ margin: 0 }}>
                        <thead>
                          <tr style={{ background: 'var(--bg-secondary)' }}>
                            <th style={{ width: '40px', textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                checked={customerDebts.length > 0 && customerDebts.every((d) => debtAllocations[d.id]?.selected)}
                                onChange={(e) => handleSelectAllDebts(e.target.checked)}
                              />
                            </th>
                            <th>{locale === 'id' ? 'No. Faktur' : 'Invoice No.'}</th>
                            <th>{locale === 'id' ? 'Jatuh Tempo' : 'Due Date'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tagihan' : 'Total'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Piutang' : 'Outstanding'}</th>
                            <th style={{ textAlign: 'right', width: '200px' }}>{locale === 'id' ? 'Nominal Bayar (Rp)' : 'Pay Amount (Rp)'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {customerDebts.map((d) => {
                            const isSelected = !!debtAllocations[d.id]?.selected;
                            const allocAmount = debtAllocations[d.id]?.amount ?? 0;
                            const isOverdue = d.dueDate && new Date(d.dueDate) < new Date();

                            return (
                              <tr
                                key={d.id}
                                style={{
                                  backgroundColor: isSelected ? 'var(--color-info-bg)' : undefined,
                                  transition: 'background-color 0.2s',
                                }}
                              >
                                <td style={{ textAlign: 'center' }}>
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => handleToggleDebt(d.id, d.remainingAmount)}
                                  />
                                </td>
                                <td>
                                  <strong style={{ fontFamily: 'var(--font-mono)' }}>{d.invoiceNumber}</strong>
                                </td>
                                <td>
                                  <span style={{ color: isOverdue ? 'var(--color-danger)' : undefined, fontWeight: isOverdue ? 600 : 400 }}>
                                    {fmtDate(d.dueDate)} {isOverdue && 'Terlambat'}
                                  </span>
                                </td>
                                <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                                  {fmtCurrency(d.totalAmount)}
                                </td>
                                <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--color-warning)' }}>
                                  {fmtCurrency(d.remainingAmount)}
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center', justifyContent: 'flex-end' }}>
                                    <input
                                      type="number"
                                      className="form-control form-control-sm"
                                      min={0}
                                      max={d.remainingAmount}
                                      value={allocAmount || ''}
                                      placeholder="0"
                                      onChange={(e) => handleAllocationAmountChange(d.id, Number(e.target.value) || 0, d.remainingAmount)}
                                      style={{ width: '130px', textAlign: 'right', fontFamily: 'var(--font-mono)' }}
                                    />
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-outline"
                                      title={locale === 'id' ? "Bayar Penuh Sisa Tagihan" : "Pay Full Outstanding"}
                                      onClick={() => handleAllocationAmountChange(d.id, d.remainingAmount, d.remainingAmount)}
                                      style={{ padding: '2px 6px', fontSize: '10px' }}
                                    >
                                      Max
                                    </button>
                                  </div>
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

              {/* Payment Details Form */}
              <div style={{ background: 'var(--bg-secondary)', padding: '16px', borderRadius: '8px', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                      {locale === 'id' ? 'Metode Pembayaran' : 'Payment Method'} <span style={{ color: 'var(--color-danger)' }}>*</span>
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
                      {(locale === 'id' ? "Total Pembayaran Diterima" : "Total Payment Received")} <span style={{ color: 'var(--color-danger)' }}>*</span>
                    </label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type="text"
                        className="form-control"
                        readOnly
                        value={fmtCurrency(receiveAmount)}
                        style={{ fontWeight: 700, fontSize: '16px', color: 'var(--color-success)', backgroundColor: 'var(--bg-card)' }}
                      />
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                      {locale === 'id' ? "Dihitung otomatis dari akumulasi alokasi faktur terpilih." : "Calculated automatically from the selected invoice allocations."}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                      {locale === 'id' ? 'No. Bukti Transfer / Referensi Bank' : 'Transfer Proof / Bank Reference #'}
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder={locale === 'id' ? "Contoh: TRF-BCA-987214" : "Example: TRF-BCA-987214"}
                      value={referenceNumber}
                      onChange={(e) => setReferenceNumber(e.target.value)}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                      {locale === 'id' ? "Catatan Pembayaran" : "Payment Notes"}
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder={locale === 'id' ? "Contoh: Pelunasan invoice batch Maret..." : "Example: March invoice batch settlement..."}
                      value={receiveNotes}
                      onChange={(e) => setReceiveNotes(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setReceiveModalOpen(false)}>
                  {locale === 'id' ? "Batal" : "Cancel"}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submittingPayment || customerDebts.length === 0 || receiveAmount <= 0}
                >
                  {submittingPayment ? (locale === 'id' ? "Memproses Alokasi..." : "Processing allocation...") : (locale === 'id' ? `Simpan Pembayaran (${fmtCurrency(receiveAmount)})` : `Save Payment (${fmtCurrency(receiveAmount)})`)}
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
              {locale === 'id' ? "Otorisasi Batal Bayar (Void Payment)" : "Void Payment Authorization"}
            </h3>
            <button className="btn btn-ghost" onClick={() => setVoidModalOpen(false)}>✕</button>
          </div>

          {paymentToVoid && (
            <form onSubmit={handleVoidPaymentSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: 'var(--color-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px', padding: '12px', fontSize: '13px' }}>
                <div style={{ fontWeight: 700, color: 'var(--color-danger)', marginBottom: '4px' }}>
                  Bukti Pembayaran #{paymentToVoid.paymentNumber}
                </div>
                <div>{locale === 'id' ? "Pelanggan:" : "Customer:"} <strong>{paymentToVoid.salesInvoice?.customer?.name || paymentToVoid.salesOrder?.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong></div>
                <div>Nominal: <strong>{fmtCurrency(paymentToVoid.amount)}</strong> ({paymentToVoid.paymentMethod?.name || 'Cash'})</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
                  {locale === 'id' ? "Pembatalan pembayaran akan membatalkan penerimaan uang dan mengembalikan sisa saldo tagihan piutang faktur terkait." : "Voiding the payment cancels the money received and restores the outstanding receivable of the related invoices."}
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
                  placeholder={locale === 'id' ? "Contoh: Salah input nominal, pembayaran ganda, transfer dibatalkan bank..." : "Example: Wrong amount, duplicate payment, transfer cancelled by bank..."}
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Pilih Supervisor / Otorisator <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{locale === 'id' ? '(jika PIN diisi)' : '(when a PIN is entered)'}</span>
                </label>
                <select
                  className="form-control"
                  value={voidSupervisorUserId}
                  onChange={(e) => setVoidSupervisorUserId(e.target.value)}
                >
                  <option value="">{locale === 'id' ? "-- Pilih Supervisor yang Otorisasi --" : "-- Select Authorizing Supervisor --"}</option>
                  {supervisors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName} ({s.roles?.join(', ') || 'Supervisor'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  PIN Otorisasi Supervisor <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{locale === 'id' ? '(jika diwajibkan kebijakan)' : '(if required by policy)'}</span>
                </label>
                <input
                  type="password"
                  className="form-control"
                  placeholder={locale === 'id' ? "Masukkan 6 digit PIN Supervisor..." : 'Enter 6-digit Supervisor PIN...'}
                  value={voidSupervisorPin}
                  onChange={(e) => setVoidSupervisorPin(e.target.value)}
                  maxLength={10}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setVoidModalOpen(false)}>
                  {locale === 'id' ? "Batal" : "Cancel"}
                </button>
                <button type="submit" className="btn btn-danger" disabled={submittingVoid}>
                  {submittingVoid ? 'Memproses...' : (locale === 'id' ? 'Konfirmasi Batal Bayar (VOID)' : 'Confirm Void Payment')}
                </button>
              </div>
            </form>
          )}
        </div>
      </ModalPortal>

      {/* Modal Detail Pembayaran */}
      <ModalPortal isOpen={detailModalOpen} onClose={() => setDetailModalOpen(false)}>
        {selectedPaymentDetail && (
          <div className="card modal-card" style={{ maxWidth: '650px', width: '96vw', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)', margin: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '16px', marginBottom: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                  <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>
                    Bukti Pembayaran #{selectedPaymentDetail.paymentNumber}
                  </h3>
                  {selectedPaymentDetail.status === 'VOIDED' ? (
                    <span className="badge badge-danger">VOIDED</span>
                  ) : (
                    <span className="badge badge-success">SUKSES</span>
                  )}
                </div>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
                  Tanggal: {fmtDate(selectedPaymentDetail.paymentDate)} &bull; Metode: <strong>{selectedPaymentDetail.paymentMethod?.name || 'Cash'}</strong>
                </p>
              </div>
              <button className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>✕</button>
            </div>

            {/* KPI Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '20px' }}>
              <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '14px' }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Total Nominal Terbayar
                </div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: selectedPaymentDetail.status === 'VOIDED' ? 'var(--text-muted)' : 'var(--color-success)', marginTop: '4px', textDecoration: selectedPaymentDetail.status === 'VOIDED' ? 'line-through' : 'none' }}>
                  {fmtCurrency(selectedPaymentDetail.amount)}
                </div>
              </div>

              <div style={{ background: 'var(--color-info-bg)', border: '1px solid rgba(59, 130, 246, 0.2)', borderRadius: '8px', padding: '14px' }}>
                <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  {locale === 'id' ? "Metode Pembayaran" : "Payment Method"}
                </div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--brand-ocean)', marginTop: '4px' }}>
                  {selectedPaymentDetail.paymentMethod?.name || 'Cash'}
                </div>
              </div>
            </div>

            {/* Informational Details Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '16px', fontSize: '13px' }}>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: '11px', marginBottom: '2px' }}>{locale === 'id' ? "Pelanggan" : "Customer"}</div>
                <div style={{ fontWeight: 600 }}>{selectedPaymentDetail.salesInvoice?.customer?.name || selectedPaymentDetail.salesOrder?.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: '11px', marginBottom: '2px' }}>{locale === 'id' ? "Outlet / Kasir" : "Outlet / Cashier"}</div>
                <div><strong>{selectedPaymentDetail.outlet?.name || '-'}</strong> &bull; {selectedPaymentDetail.cashier?.displayName || '-'}</div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: '11px', marginBottom: '2px' }}>{locale === 'id' ? "Dokumen Terkait" : "Related Documents"}</div>
                <div style={{ fontFamily: 'var(--font-mono)' }}>
                  {selectedPaymentDetail.salesInvoice?.invoiceNumber ? (
                    <span>{locale === 'id' ? "Faktur:" : "Invoice:"} <strong>{selectedPaymentDetail.salesInvoice.invoiceNumber}</strong></span>
                  ) : selectedPaymentDetail.salesOrder?.orderNumber ? (
                    <span>{locale === 'id' ? "Pesanan:" : "Order:"} <strong>{selectedPaymentDetail.salesOrder.orderNumber}</strong></span>
                  ) : (
                    <span>{locale === 'id' ? "Alokasi Piutang AR" : "AR Receivable Allocation"}</span>
                  )}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: '11px', marginBottom: '2px' }}>{locale === 'id' ? "No. Referensi Transaksi" : "Transaction Reference No."}</div>
                <div style={{ fontFamily: 'var(--font-mono)' }}>{selectedPaymentDetail.referenceNumber || '-'}</div>
              </div>
              {selectedPaymentDetail.notes && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ color: 'var(--text-muted)', fontSize: '11px', marginBottom: '2px' }}>{locale === 'id' ? "Catatan Pembayaran" : "Payment Notes"}</div>
                  <div style={{ background: 'var(--bg-secondary)', padding: '8px 12px', borderRadius: '6px' }}>{selectedPaymentDetail.notes}</div>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setDetailModalOpen(false)}>
                {locale === 'id' ? "Tutup" : "Close"}
              </button>
            </div>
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
