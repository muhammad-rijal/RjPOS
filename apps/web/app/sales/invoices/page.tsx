'use client';

import React, { useEffect, useState, Suspense, useRef } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';

interface CustomerItem {
  id: string;
  name: string;
  code: string;
  phone?: string;
  email?: string;
  creditLimit: number;
  allowTop: boolean;
  paymentTerm?: { name: string; dueDays: number };
}

interface SalesInvoiceItem {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string;
  status: 'PAID' | 'PARTIALLY_PAID' | 'UNPAID' | 'OVERDUE' | 'CANCELLED';
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  notes?: string;
  outlet?: { id: string; name: string };
  customer?: { id: string; name: string; phone?: string; email?: string; creditLimit?: number; allowTop?: boolean };
  lines?: {
    id: string;
    product?: { id: string; name: string; sku: string; baseUom?: { code: string; name: string } };
    uom?: { name: string; code?: string };
    quantity: number;
    unitPrice: number;
    taxAmount: number;
    subtotal: number;
  }[];
  salesOrder?: {
    cashier?: { id?: string; displayName?: string };
  };
  payments?: {
    id: string;
    paymentNumber: string;
    referenceNumber?: string;
    amount: number;
    paymentDate: string;
    paymentMethod?: { id?: string; name: string; type: string };
    cashier?: { id?: string; displayName?: string };
    status?: string;
    notes?: string;
  }[];
  customerDebts?: {
    id: string;
    remainingAmount: number;
    status: string;
    dueDate?: string;
  }[];
}

function SalesInvoicesContent() {
  const { locale, t } = useI18n();
  const { toast } = useToast();
  const { activeOutlet } = useAuth();
  const [invoices, setInvoices] = useState<SalesInvoiceItem[]>([]);
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Detail Modal
  const [selectedInvoice, setSelectedInvoice] = useState<SalesInvoiceItem | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  // Consolidated Invoice from Orders Modal State
  const [consolidateModalOpen, setConsolidateModalOpen] = useState(false);
  const [consolidateCustomerId, setConsolidateCustomerId] = useState('');
  const [uninvoicedOrders, setUninvoicedOrders] = useState<any[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [consolidateTerms, setConsolidateTerms] = useState('NET_30');
  const [consolidateDueDate, setConsolidateDueDate] = useState('');
  const [consolidateNotes, setConsolidateNotes] = useState('');
  const [submittingConsolidate, setSubmittingConsolidate] = useState(false);

  // Void Invoice Modal State
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [invoiceToVoid, setInvoiceToVoid] = useState<SalesInvoiceItem | null>(null);
  const [voidSupervisorPin, setVoidSupervisorPin] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [submittingVoid, setSubmittingVoid] = useState(false);

  // Void Payment Modal State (from Invoice Detail Drawer)
  const [voidPaymentModalOpen, setVoidPaymentModalOpen] = useState(false);
  const [paymentToVoid, setPaymentToVoid] = useState<any | null>(null);
  const [voidPaymentSupervisorPin, setVoidPaymentSupervisorPin] = useState('');
  const [voidPaymentReason, setVoidPaymentReason] = useState('');
  const [submittingVoidPayment, setSubmittingVoidPayment] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    if (type === 'success') toast.success(message);
    else toast.error(message);
  };

  const loadUninvoicedOrdersForCustomer = async (customerId: string) => {
    if (!customerId) {
      setUninvoicedOrders([]);
      setSelectedOrderIds([]);
      return;
    }
    setLoadingOrders(true);
    try {
      const outletParam = activeOutlet && activeOutlet.id !== 'ALL' ? `&outletId=${activeOutlet.id}` : '';
      const res = await api.get<any[]>(`/pos/orders?customerId=${customerId}&uninvoicedOnly=true${outletParam}`);
      const ords = Array.isArray(res) ? res : (res as any)?.data || [];
      setUninvoicedOrders(ords);
      setSelectedOrderIds(ords.map((o: any) => o.id));
    } catch {
      setUninvoicedOrders([]);
      setSelectedOrderIds([]);
    } finally {
      setLoadingOrders(false);
    }
  };

  const handleOpenVoidPaymentModal = (p: any) => {
    if (p.status === 'VOIDED') {
      showNotification('error', 'Pembayaran ini sudah berstatus VOIDED (Dibatalkan)');
      return;
    }
    setPaymentToVoid(p);
    setVoidPaymentSupervisorPin('');
    setVoidPaymentReason('');
    setVoidPaymentModalOpen(true);
  };

  const handleVoidPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentToVoid) return;
    if (!voidPaymentSupervisorPin.trim() || !voidPaymentReason.trim()) {
      showNotification('error', 'PIN Supervisor dan Alasan Batal Bayar wajib diisi');
      return;
    }
    setSubmittingVoidPayment(true);
    try {
      await api.post(`/pos/payments/${paymentToVoid.id}/void`, {
        supervisorPin: voidPaymentSupervisorPin,
        reason: voidPaymentReason,
      });
      showNotification('success', `Pembayaran #${paymentToVoid.paymentNumber} berhasil dibatalkan (VOID).`);
      setVoidPaymentModalOpen(false);
      setPaymentToVoid(null);

      // Refresh both invoices list and current selected invoice
      await loadData();
      if (selectedInvoice) {
        try {
          const updatedInv = await api.get<SalesInvoiceItem>(`/pos/invoices/${selectedInvoice.id}`);
          if (updatedInv) setSelectedInvoice(updatedInv);
        } catch {}
      }
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal membatalkan pembayaran');
    } finally {
      setSubmittingVoidPayment(false);
    }
  };

  const handleOpenConsolidateModal = () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showNotification('error', locale === 'id' ? 'Silakan pilih spesifik cabang outlet pada header sebelum membuat Faktur Konsolidasi.' : 'Please select a specific outlet in the header before creating a Consolidated Invoice.');
      return;
    }
    setConsolidateCustomerId('');
    setUninvoicedOrders([]);
    setSelectedOrderIds([]);
    setConsolidateTerms('NET_30');
    setConsolidateDueDate('');
    setConsolidateNotes('');
    setConsolidateModalOpen(true);
  };

  const handleCreateConsolidatedInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consolidateCustomerId) {
      showNotification('error', 'Pilih Pelanggan terlebih dahulu');
      return;
    }
    if (selectedOrderIds.length === 0) {
      showNotification('error', 'Pilih minimal 1 pesanan penjualan untuk digabungkan');
      return;
    }

    setSubmittingConsolidate(true);
    try {
      const targetOutletId = activeOutlet?.id && activeOutlet.id !== 'ALL' ? activeOutlet.id : (outlets[0]?.id || '');
      const res: any = await api.post('/pos/invoices/from-orders', {
        outletId: targetOutletId,
        customerId: consolidateCustomerId,
        salesOrderIds: selectedOrderIds,
        termsOfPayment: consolidateTerms,
        dueDate: consolidateDueDate || undefined,
        notes: consolidateNotes || undefined,
      });

      showNotification('success', `Faktur Konsolidasi #${res.invoiceNumber} (${res.orderCount} Pesanan) berhasil diterbitkan!`);
      setConsolidateModalOpen(false);
      setConsolidateCustomerId('');
      setSelectedOrderIds([]);
      setUninvoicedOrders([]);
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal menerbitkan faktur konsolidasi');
    } finally {
      setSubmittingConsolidate(false);
    }
  };

  const handleOpenVoidModal = (inv: SalesInvoiceItem) => {
    if (Number(inv.paidAmount) > 0.001) {
      showNotification('error', `Faktur #${inv.invoiceNumber} memiliki pembayaran aktif sebesar ${fmtCurrency(inv.paidAmount)}. Silakan lakukan Batal Bayar (Void Payment) pada menu Pembayaran terlebih dahulu sebelum membatalkan faktur.`);
      return;
    }
    setInvoiceToVoid(inv);
    setVoidSupervisorPin('');
    setVoidReason('');
    setVoidModalOpen(true);
  };

  const handleVoidInvoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceToVoid) return;
    if (!voidSupervisorPin.trim() || !voidReason.trim()) {
      showNotification('error', 'PIN Supervisor dan Alasan Batal Faktur wajib diisi');
      return;
    }

    setSubmittingVoid(true);
    try {
      await api.post(`/pos/invoices/${invoiceToVoid.id}/void`, {
        supervisorPin: voidSupervisorPin,
        reason: voidReason,
      });
      showNotification('success', `Faktur #${invoiceToVoid.invoiceNumber} berhasil dibatalkan (VOID). Stok telah dikembalikan.`);
      setVoidModalOpen(false);
      setDetailModalOpen(false);
      setInvoiceToVoid(null);
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal membatalkan faktur');
    } finally {
      setSubmittingVoid(false);
    }
  };

  const latestReqIdRef = useRef(0);

  const loadData = async () => {
    const reqId = ++latestReqIdRef.current;
    try {
      setLoading(true);
      const [invRes, custRes, outRes] = await Promise.all([
        api.get<SalesInvoiceItem[]>('/pos/invoices').catch(() => []),
        api.get<CustomerItem[]>('/contacts/customers?limit=200').catch(() => []),
        api.get<any[]>('/company/outlets').catch(() => []),
      ]);

      const invList = Array.isArray(invRes) ? invRes : (invRes as any)?.data || [];
      const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.data || [];
      const outList = Array.isArray(outRes) ? outRes : (outRes as any)?.data || [];

      if (reqId === latestReqIdRef.current) {
        setInvoices(invList);
        setCustomers(custList);
        setOutlets(outList);
      }
    } catch (err: any) {
      if (reqId === latestReqIdRef.current) {
        console.warn('Failed loading data:', err);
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
  }, [search, statusFilter]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setDetailModalOpen(false);
      setSelectedInvoice(null);
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    setDetailModalOpen(true);
    try {
      const full = await api.get<SalesInvoiceItem>(`/pos/invoices/${id}`);
      setSelectedInvoice(full);
    } catch {
      // fallback
    } finally {
      setDetailLoading(false);
    }
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const fmtCurrency = (v: number) => `Rp ${Number(v || 0).toLocaleString(currencyLocale)}`;
  const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'medium' }) : '-';

  const totalArOutstanding = invoices.reduce((s, o) => s + Number(o.outstandingAmount || 0), 0);
  const totalUnpaidCount = invoices.filter((o) => o.status === 'UNPAID' || o.status === 'PARTIALLY_PAID').length;
  const totalPaidVolume = invoices.reduce((s, o) => s + Number(o.paidAmount || 0), 0);

  const filteredInvoices = invoices.filter((o) => {
    if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      o.invoiceNumber.toLowerCase().includes(q) ||
      o.customer?.name?.toLowerCase().includes(q) ||
      o.outlet?.name?.toLowerCase().includes(q)
    );
  });

  const paginatedInvoices = filteredInvoices.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <span>{t('nav.salesOperations')}</span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{t('sales.invoicesTitle')}</span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '6px' }}>{t('sales.invoicesTitle')}</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
            {locale === 'id'
              ? 'Faktur penjualan resmi yang diterbitkan dari Pesanan Penjualan (Sales Orders) pelanggan TOP.'
              : t('sales.invoicesSubtitle')}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px' }}>
          <button type="button" className="btn btn-primary" onClick={handleOpenConsolidateModal}>
            📄 {locale === 'id' ? 'Terbitkan Faktur dari Order Pelanggan' : 'Create Invoice from Orders'}
          </button>
          <Link href="/sales/payments" className="btn btn-secondary">
            {t('sales.recordPayment')}
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {t('sales.kpiOutstandingAr')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--color-warning)' }}>{fmtCurrency(totalArOutstanding)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('sales.kpiOutstandingArDesc')}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {t('sales.kpiPendingInvoices')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--brand-ocean)' }}>{totalUnpaidCount} {locale === 'id' ? 'Faktur' : 'Invoices'}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('sales.kpiPendingInvoicesDesc')}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {t('sales.kpiCollectedPayments')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--color-success)' }}>{fmtCurrency(totalPaidVolume)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('sales.kpiCollectedPaymentsDesc')}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="form-control"
            placeholder={locale === 'id' ? 'Cari no faktur, pelanggan, outlet...' : 'Search invoice no, customer, outlet...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: '350px' }}
          />

          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            {['ALL', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERDUE'].map((st) => (
              <button
                key={st}
                type="button"
                className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-ghost'}`}
                style={{ border: statusFilter === st ? 'none' : '1px solid var(--border-color)' }}
                onClick={() => setStatusFilter(st)}
              >
                {st === 'ALL' ? t('sales.allStatuses') : st}
              </button>
            ))}
          </div>

          <span style={{ fontSize: '13px', color: 'var(--text-muted)', marginLeft: 'auto' }}>
            {locale === 'id' ? `Menampilkan ${filteredInvoices.length} faktur` : `Showing ${filteredInvoices.length} invoices`}
          </span>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="card">
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('sales.invoiceNumber')}</th>
                <th>{t('sales.invoiceDate')}</th>
                <th>{t('sales.dueDate')}</th>
                <th>{t('sales.customer')}</th>
                <th>{t('outlet.title').split('&')[0]?.trim() || 'Outlet'}</th>
                <th>{t('common.status')}</th>
                <th style={{ textAlign: 'right' }}>{t('common.total')}</th>
                <th style={{ textAlign: 'right' }}>{t('sales.outstanding')}</th>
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
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    {t('sales.noInvoices')}
                  </td>
                </tr>
              ) : (
                paginatedInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <strong style={{ fontFamily: 'var(--font-mono)' }}>{inv.invoiceNumber}</strong>
                    </td>
                    <td>{fmtDate(inv.invoiceDate)}</td>
                    <td>
                      <span style={{ color: inv.outstandingAmount > 0 && inv.dueDate && new Date(inv.dueDate) < new Date() ? 'var(--color-danger)' : 'inherit' }}>
                        {fmtDate(inv.dueDate)}
                      </span>
                    </td>
                    <td>
                      <strong>{inv.customer?.name || 'Pelanggan Umum'}</strong>
                      {inv.customer?.allowTop && (
                        <span className="badge badge-neutral" style={{ fontSize: '10px', marginLeft: '4px' }}>TOP Aktif</span>
                      )}
                    </td>
                    <td>{inv.outlet?.name || '-'}</td>
                    <td>
                      <span
                        className={`badge ${
                          inv.status === 'PAID'
                            ? 'badge-success'
                            : inv.status === 'PARTIALLY_PAID'
                            ? 'badge-warning'
                            : inv.status === 'OVERDUE'
                            ? 'badge-danger'
                            : 'badge-neutral'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                      {fmtCurrency(inv.totalAmount)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: inv.outstandingAmount > 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                      {fmtCurrency(inv.outstandingAmount)}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <ActionMenu
                        items={[
                          {
                            label: 'Detail Faktur',
                            icon: '🔍',
                            onClick: () => openDetail(inv.id),
                          },
                          {
                            label: 'Catat Pelunasan',
                            icon: '💳',
                            href: `/sales/payments?invoiceId=${inv.id}`,
                            hidden: inv.status === 'PAID' || inv.status === 'CANCELLED',
                          },
                          {
                            label: 'Cetak Faktur',
                            icon: '🖨️',
                            onClick: () => {
                              openDetail(inv.id);
                              setTimeout(() => window.print(), 500);
                            },
                          },
                          {
                            label: 'Batal Faktur (Void)',
                            icon: '❌',
                            danger: true,
                            hidden: inv.status === 'CANCELLED' || inv.status === (('VOIDED' as any)),
                            onClick: () => handleOpenVoidModal(inv),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredInvoices.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="faktur"
        />
      </div>

      {/* Invoice Detail Modal */}
      <ModalPortal isOpen={detailModalOpen} onClose={() => setDetailModalOpen(false)}>
        <div className="card" style={{ maxWidth: '800px', width: '96vw', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)', margin: 'auto' }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700 }}>Faktur Penjualan #{selectedInvoice?.invoiceNumber}</h2>
              <span className={`badge ${selectedInvoice?.status === 'PAID' ? 'badge-success' : 'badge-warning'}`}>
                {selectedInvoice?.status}
              </span>
            </div>
            <button className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>✕</button>
          </div>

          {detailLoading ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>Memuat detail faktur...</div>
          ) : selectedInvoice && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', padding: '12px', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px' }}>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Pelanggan</div>
                  <strong>{selectedInvoice.customer?.name || 'Pelanggan Umum'}</strong>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{selectedInvoice.customer?.phone || selectedInvoice.customer?.email}</div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Tanggal Faktur</div>
                  <strong>{fmtDate(selectedInvoice.invoiceDate)}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Jatuh Tempo</div>
                  <strong>{fmtDate(selectedInvoice.dueDate)}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Sisa Tagihan (Piutang)</div>
                  <strong style={{ color: selectedInvoice.outstandingAmount > 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                    {fmtCurrency(selectedInvoice.outstandingAmount)}
                  </strong>
                </div>
              </div>

              {/* Line Items */}
              <div>
                <h4 style={{ fontSize: '14px', marginBottom: '8px' }}>Rincian Barang</h4>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty' : 'Qty'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Pajak' : 'Tax'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal' : 'Subtotal'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedInvoice.lines?.map((l) => (
                      <tr key={l.id}>
                        <td>
                          <strong>{l.product?.name}</strong>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SKU: {l.product?.sku}</div>
                        </td>
                        <td style={{ textAlign: 'right' }}>{Number(l.quantity).toLocaleString()}</td>
                        <td style={{ textAlign: 'right' }}>{fmtCurrency(l.unitPrice)}</td>
                        <td style={{ textAlign: 'right' }}>{fmtCurrency(l.taxAmount)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtCurrency(l.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Payments */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>
                    {locale === 'id' ? 'Riwayat Pembayaran Faktur' : 'Invoice Payment History'}
                  </h4>
                  {selectedInvoice.paidAmount > 0 && (
                    <span className="badge badge-success" style={{ fontWeight: 700 }}>
                      {locale === 'id' ? `Total Terbayar: ${fmtCurrency(selectedInvoice.paidAmount)}` : `Paid: ${fmtCurrency(selectedInvoice.paidAmount)}`}
                    </span>
                  )}
                </div>
                {selectedInvoice.payments && selectedInvoice.payments.length > 0 ? (
                  <div className="table-responsive" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
                    <table className="table" style={{ margin: 0, fontSize: '13px' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'No. Pembayaran / Ref' : 'Payment # / Ref'}</th>
                          <th>{locale === 'id' ? 'Tanggal Bayar' : 'Payment Date'}</th>
                          <th>{locale === 'id' ? 'Metode Pembayaran' : 'Payment Method'}</th>
                          <th>{locale === 'id' ? 'Kasir / Penerima' : 'Cashier / Receiver'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nominal Dibayar' : 'Payment Amount'}</th>
                          <th>Status</th>
                          <th>{locale === 'id' ? 'Catatan' : 'Notes'}</th>
                          <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedInvoice.payments.map((p) => {
                          const isVoided = p.status === 'VOIDED';
                          return (
                            <tr key={p.id} style={{ opacity: isVoided ? 0.6 : 1 }}>
                              <td>
                                <strong style={{ fontFamily: 'var(--font-mono)' }}>{p.paymentNumber}</strong>
                                {p.referenceNumber && (
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Ref: {p.referenceNumber}</div>
                                )}
                              </td>
                              <td>{fmtDate(p.paymentDate)}</td>
                              <td>
                                <span className="badge badge-info" style={{ fontWeight: 600 }}>
                                  {p.paymentMethod?.name || 'Cash'}
                                </span>
                              </td>
                              <td style={{ fontSize: '12px' }}>
                                {p.cashier?.displayName || selectedInvoice.salesOrder?.cashier?.displayName || '-'}
                              </td>
                              <td
                                style={{
                                  textAlign: 'right',
                                  fontWeight: 700,
                                  color: isVoided ? 'var(--text-muted)' : 'var(--color-success)',
                                  textDecoration: isVoided ? 'line-through' : 'none',
                                }}
                              >
                                {fmtCurrency(p.amount)}
                              </td>
                              <td>
                                {isVoided ? (
                                  <span className="badge badge-danger">VOIDED</span>
                                ) : (
                                  <span className="badge badge-success">COMPLETED</span>
                                )}
                              </td>
                              <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                                {p.notes || '-'}
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                {!isVoided ? (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ color: 'var(--color-danger)', fontSize: '12px', padding: '2px 8px' }}
                                    title="Batal Bayar (Void Payment)"
                                    onClick={() => handleOpenVoidPaymentModal(p)}
                                  >
                                    ❌ {locale === 'id' ? 'Batal Bayar' : 'Void'}
                                  </button>
                                ) : (
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Dibatalkan</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div style={{ padding: '16px', textAlign: 'center', background: 'var(--bg-secondary)', borderRadius: '6px', fontSize: '13px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Belum ada riwayat pembayaran untuk faktur ini.' : 'No payment records found for this invoice.'}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                  🖨️ Cetak Faktur (Invoice)
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>
                  Tutup
                </button>
              </div>
            </div>
          )}
        </div>
      </ModalPortal>

      {/* Modal Terbitkan Faktur dari Order Pelanggan (Consolidated Invoice) */}
      <ModalPortal isOpen={consolidateModalOpen} onClose={() => setConsolidateModalOpen(false)}>
        <div className="card modal-card-lg" style={{ maxWidth: '850px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                📄 Terbitkan Faktur dari Order Pelanggan (Consolidated Invoice)
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                Gabungkan beberapa Pesanan Penjualan (Sales Order TOP) dari pelanggan yang sama ke dalam 1 Faktur Penjualan.
              </p>
            </div>
            <button className="btn btn-ghost" onClick={() => setConsolidateModalOpen(false)}>✕</button>
          </div>

          <form onSubmit={handleCreateConsolidatedInvoice} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                Pilih Pelanggan TOP <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <SearchableSelect
                options={customers.map((c) => ({
                  value: c.id,
                  label: `👤 ${c.name}`,
                  subLabel: `${c.phone ? `📞 ${c.phone}` : ''}${c.allowTop ? ' • ✓ TOP Aktif' : ''}${c.paymentTerm ? ` • ${c.paymentTerm.name}` : ''}`,
                }))}
                value={consolidateCustomerId}
                onChange={(val) => {
                  setConsolidateCustomerId(val);
                  loadUninvoicedOrdersForCustomer(val);
                  const cust = customers.find((c) => c.id === val);
                  if (cust?.paymentTerm?.name) {
                    if (cust.paymentTerm.dueDays === 7) setConsolidateTerms('NET_7');
                    else if (cust.paymentTerm.dueDays === 14) setConsolidateTerms('NET_14');
                    else if (cust.paymentTerm.dueDays === 30) setConsolidateTerms('NET_30');
                    else if (cust.paymentTerm.dueDays === 60) setConsolidateTerms('NET_60');
                  }
                }}
                placeholder="-- Cari dan Pilih Pelanggan TOP --"
                searchPlaceholder="Ketik nama pelanggan..."
              />
            </div>

            {consolidateCustomerId && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 700 }}>
                    Daftar Pesanan Belum Difakturkan ({uninvoicedOrders.length} Pesanan)
                  </label>
                  {uninvoicedOrders.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ fontSize: '12px' }}
                      onClick={() => {
                        if (selectedOrderIds.length === uninvoicedOrders.length) {
                          setSelectedOrderIds([]);
                        } else {
                          setSelectedOrderIds(uninvoicedOrders.map((o) => o.id));
                        }
                      }}
                    >
                      {selectedOrderIds.length === uninvoicedOrders.length ? 'Batal Pilih Semua' : 'Pilih Semua'}
                    </button>
                  )}
                </div>

                {loadingOrders ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    Memuat daftar pesanan pelanggan...
                  </div>
                ) : uninvoicedOrders.length === 0 ? (
                  <div style={{ padding: '24px', textAlign: 'center', background: 'var(--bg-canvas)', borderRadius: '8px', border: '1px dashed var(--border-subtle)', color: 'var(--text-muted)' }}>
                    Tidak ada pesanan penjualan aktif yang belum difakturkan untuk pelanggan ini.
                  </div>
                ) : (
                  <div style={{ border: '1px solid var(--border-subtle)', borderRadius: '8px', overflow: 'hidden' }}>
                    <table className="data-table" style={{ margin: 0 }}>
                      <thead>
                        <tr>
                          <th style={{ width: '40px', textAlign: 'center' }}>Pilih</th>
                          <th>No. Pesanan (SO)</th>
                          <th>Tanggal Pesanan</th>
                          <th>Rincian Item</th>
                          <th style={{ textAlign: 'right' }}>Total Pesanan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {uninvoicedOrders.map((ord) => {
                          const isChecked = selectedOrderIds.includes(ord.id);
                          return (
                            <tr
                              key={ord.id}
                              style={{ background: isChecked ? 'rgba(59, 130, 246, 0.06)' : 'transparent', cursor: 'pointer' }}
                              onClick={() => {
                                if (isChecked) {
                                  setSelectedOrderIds(selectedOrderIds.filter((id) => id !== ord.id));
                                } else {
                                  setSelectedOrderIds([...selectedOrderIds, ord.id]);
                                }
                              }}
                            >
                              <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedOrderIds([...selectedOrderIds, ord.id]);
                                    } else {
                                      setSelectedOrderIds(selectedOrderIds.filter((id) => id !== ord.id));
                                    }
                                  }}
                                />
                              </td>
                              <td><strong style={{ fontFamily: 'var(--font-mono)' }}>{ord.orderNumber}</strong></td>
                              <td>{fmtDate(ord.orderDate || ord.createdAt)}</td>
                              <td style={{ fontSize: '12px' }}>
                                {ord.lines?.map((l: any, idx: number) => (
                                  <span key={idx} style={{ marginRight: '6px' }}>
                                    {l.product?.name || 'Item'} ({l.quantity} {l.uom?.name || 'pcs'}){idx < ord.lines.length - 1 ? ',' : ''}
                                  </span>
                                ))}
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                                {fmtCurrency(ord.totalAmount)}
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

            {selectedOrderIds.length > 0 && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                      Syarat Pembayaran (TOP)
                    </label>
                    <select
                      className="form-control"
                      value={consolidateTerms}
                      onChange={(e) => setConsolidateTerms(e.target.value)}
                    >
                      <option value="NET_7">📅 NET 7 (Tempo 7 Hari)</option>
                      <option value="NET_14">📅 NET 14 (Tempo 14 Hari)</option>
                      <option value="NET_30">📅 NET 30 (Tempo 30 Hari)</option>
                      <option value="NET_60">📅 NET 60 (Tempo 60 Hari)</option>
                      <option value="MONTHLY_RECAP">🗓️ Rekap Bulanan (Akhir Bulan)</option>
                      <option value="COD">🤝 Cash On Delivery (COD)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                      Tanggal Jatuh Tempo (Kustom)
                    </label>
                    <input
                      type="date"
                      className="form-control"
                      value={consolidateDueDate}
                      onChange={(e) => setConsolidateDueDate(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    Catatan Faktur Gabungan
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Contoh: Rekap tagihan minggu ke-1, referensi PO vendor..."
                    value={consolidateNotes}
                    onChange={(e) => setConsolidateNotes(e.target.value)}
                  />
                </div>

                {/* Total Summary */}
                <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: '8px', border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Jumlah Pesanan Terpilih</div>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--brand-ocean)' }}>{selectedOrderIds.length} Pesanan (Sales Orders)</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Total Nilai Faktur Gabungan</div>
                    <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>
                      {fmtCurrency(
                        uninvoicedOrders
                          .filter((o) => selectedOrderIds.includes(o.id))
                          .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0)
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setConsolidateModalOpen(false)}>
                Batal
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submittingConsolidate || selectedOrderIds.length === 0}
              >
                {submittingConsolidate ? 'Menerbitkan...' : `💾 Terbitkan Faktur Gabungan (${selectedOrderIds.length} Order)`}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal Batal Faktur (Void Invoice) */}
      <ModalPortal isOpen={voidModalOpen} onClose={() => setVoidModalOpen(false)}>
        <div className="card modal-card" style={{ maxWidth: '500px', width: '100%', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--color-danger)' }}>
              ❌ Otorisasi Batal Faktur (Void Invoice)
            </h3>
            <button className="btn btn-ghost" onClick={() => setVoidModalOpen(false)}>✕</button>
          </div>

          {invoiceToVoid && (
            <form onSubmit={handleVoidInvoiceSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px', padding: '12px', fontSize: '13px' }}>
                <div style={{ fontWeight: 700, color: 'var(--color-danger)', marginBottom: '4px' }}>
                  Faktur #{invoiceToVoid.invoiceNumber}
                </div>
                <div>Pelanggan: <strong>{invoiceToVoid.customer?.name || 'Pelanggan Umum'}</strong></div>
                <div>Total Faktur: <strong>{fmtCurrency(invoiceToVoid.totalAmount)}</strong></div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
                  ⚠️ Pembatalan faktur akan membatalkan tagihan piutang dan mengembalikan stok barang ke gudang.
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Alasan Pembatalan Faktur <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <textarea
                  className="form-control"
                  rows={2}
                  required
                  placeholder="Contoh: Kesalahan pesanan, pelanggan membatalkan pesanan, dsb."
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
                  {submittingVoid ? 'Memproses...' : 'Konfirmasi Batal Faktur (VOID)'}
                </button>
              </div>
            </form>
          )}
        </div>
      </ModalPortal>

      {/* Modal Batal Bayar (Void Payment from Invoice Detail) */}
      <ModalPortal isOpen={voidPaymentModalOpen} onClose={() => setVoidPaymentModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '480px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--color-danger)' }}>
              ❌ Otorisasi Batal Bayar (Void Payment)
            </h3>
            <button className="btn btn-ghost" onClick={() => setVoidPaymentModalOpen(false)}>✕</button>
          </div>

          {paymentToVoid && (
            <form onSubmit={handleVoidPaymentSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px', padding: '12px', fontSize: '13px' }}>
                <div style={{ fontWeight: 700, color: 'var(--color-danger)', marginBottom: '4px' }}>
                  Bukti Pembayaran #{paymentToVoid.paymentNumber}
                </div>
                <div>Faktur: <strong>{selectedInvoice?.invoiceNumber}</strong></div>
                <div>Nominal: <strong>{fmtCurrency(paymentToVoid.amount)}</strong> ({paymentToVoid.paymentMethod?.name || 'Cash'})</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
                  ⚠️ Pembatalan pembayaran akan memulihkan sisa tagihan piutang faktur ini.
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Alasan Batal Bayar <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <textarea
                  className="form-control"
                  rows={2}
                  required
                  placeholder="Contoh: Kesalahan input nominal, transfer gagal / ditolak, dsb."
                  value={voidPaymentReason}
                  onChange={(e) => setVoidPaymentReason(e.target.value)}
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
                  value={voidPaymentSupervisorPin}
                  onChange={(e) => setVoidPaymentSupervisorPin(e.target.value)}
                  maxLength={10}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setVoidPaymentModalOpen(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-danger" disabled={submittingVoidPayment}>
                  {submittingVoidPayment ? 'Memproses...' : 'Konfirmasi Batal Bayar (VOID)'}
                </button>
              </div>
            </form>
          )}
        </div>
      </ModalPortal>
    </div>
  );
}

export default function SalesInvoicesPage() {
  return (
    <Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-muted)' }}>Memuat Faktur Penjualan...</div>}>
      <SalesInvoicesContent />
    </Suspense>
  );
}
