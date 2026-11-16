'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast-context';
import { Pagination } from '@/components/common/Pagination';
import { ModalPortal } from '@/components/common/Modal';

interface ApAllocationItem {
  id: string;
  amount: number;
  paymentMethodId?: string;
  paymentMethod?: { id: string; name: string; type: string };
  referenceNumber?: string;
  allocatedAt: string;
  notes?: string;
  purchaseInvoice?: {
    id: string;
    invoiceNumber: string;
    totalAmount: number;
    outstandingAmount: number;
    status: string;
    supplier?: { id: string; name: string; code: string };
  };
}

interface PurchaseInvoiceOption {
  id: string;
  outletId?: string | null;
  invoiceNumber: string;
  totalAmount: number;
  outstandingAmount: number;
  status: string;
  supplier?: { id: string; name: string };
}

interface PaymentMethodOption {
  id: string;
  code: string;
  name: string;
  type: string;
}

function ProcurementPaymentsContent() {
  const { locale } = useI18n();
  const { activeOutlet, selectedOutletIds } = useAuth();
  const { showToast } = useToast();

  const [allocations, setAllocations] = useState<ApAllocationItem[]>([]);
  const [unpaidBills, setUnpaidBills] = useState<PurchaseInvoiceOption[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Pay AP Bill Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [selectedBillId, setSelectedBillId] = useState('');
  const [payForm, setPayForm] = useState({
    amount: '' as number | '',
    paymentMethodId: '',
    referenceNumber: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  // Supervisor list for PIN authorization
  const [supervisors, setSupervisors] = useState<any[]>([]);

  // Void AP Payment Modal State
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [allocationToVoid, setAllocationToVoid] = useState<ApAllocationItem | null>(null);
  const [voidSupervisorUserId, setVoidSupervisorUserId] = useState('');
  const [voidSupervisorPin, setVoidSupervisorPin] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [submittingVoid, setSubmittingVoid] = useState(false);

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

  const loadSupervisors = async () => {
    try {
      const res: any = await api.get('/company/supervisors');
      const sups = Array.isArray(res) ? res : res?.data || [];
      setSupervisors(sups);
    } catch (e) {
      console.warn('Failed loading supervisors', e);
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [invRes, pmRes, supsRes] = await Promise.all([
        api.get<any[]>('/procurement/purchase-invoices'),
        api.get<PaymentMethodOption[]>('/company/payment-methods'),
        api.get<any[]>('/company/supervisors').catch(() => []),
      ]);

      const invoices = Array.isArray(invRes) ? invRes : (invRes as any)?.data || [];
      const pms = Array.isArray(pmRes) ? pmRes : (pmRes as any)?.data || [];
      const sups = Array.isArray(supsRes) ? supsRes : (supsRes as any)?.data || [];
      setSupervisors(sups);

      // Extract all AP allocations with invoice reference
      const allAllocs: ApAllocationItem[] = [];
      const billOptions: PurchaseInvoiceOption[] = [];

      for (const inv of invoices) {
        if (inv.outstandingAmount > 0 && inv.status !== 'CANCELLED') {
          billOptions.push({
            id: inv.id,
            outletId: inv.outletId || inv.outlet?.id || inv.purchaseReceipt?.warehouse?.outletId || null,
            invoiceNumber: inv.invoiceNumber,
            totalAmount: inv.totalAmount,
            outstandingAmount: inv.outstandingAmount,
            status: inv.status,
            supplier: inv.supplier,
          });
        }
        if (inv.apAllocations && Array.isArray(inv.apAllocations)) {
          for (const alloc of inv.apAllocations) {
            allAllocs.push({
              ...alloc,
              purchaseInvoice: {
                id: inv.id,
                invoiceNumber: inv.invoiceNumber,
                totalAmount: inv.totalAmount,
                outstandingAmount: inv.outstandingAmount,
                status: inv.status,
                supplier: inv.supplier,
              },
            });
          }
        }
      }

      // Sort by newest payment date
      allAllocs.sort((a, b) => new Date(b.allocatedAt).getTime() - new Date(a.allocatedAt).getTime());

      setAllocations(allAllocs);
      setUnpaidBills(billOptions);
      setPaymentMethods(pms);
    } catch (err: any) {
      console.warn('Failed loading AP payments data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeOutlet?.id, selectedOutletIds]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setPayModalOpen(false);
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, methodFilter]);

  const handleOpenVoidPayment = (alloc: ApAllocationItem) => {
    loadSupervisors();
    setAllocationToVoid(alloc);
    setVoidSupervisorUserId('');
    setVoidSupervisorPin('');
    setVoidReason('');
    setVoidModalOpen(true);
  };

  const handleVoidPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocationToVoid) return;
    if (!voidSupervisorPin.trim() || !voidReason.trim()) {
      showToast('PIN Supervisor dan Alasan Batal Bayar wajib diisi', 'error');
      return;
    }
    if (supervisors.length > 0 && !voidSupervisorUserId) {
      showToast('Pilih User Supervisor yang memberikan otorisasi', 'error');
      return;
    }

    setSubmittingVoid(true);
    try {
      await api.post(`/procurement/purchase-invoices/payments/${allocationToVoid.id}/void`, {
        supervisorPin: voidSupervisorPin,
        supervisorUserId: voidSupervisorUserId || undefined,
        reason: voidReason,
      });
      showToast(locale === 'id' ? 'Pembayaran tagihan vendor berhasil dibatalkan (VOID).' : 'AP Payment voided successfully.', 'success');
      setVoidModalOpen(false);
      setAllocationToVoid(null);
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Gagal membatalkan pembayaran hutang', 'error');
    } finally {
      setSubmittingVoid(false);
    }
  };

  const handleOpenPayModal = (billId?: string) => {
    setSelectedBillId(billId || '');
    const bill = unpaidBills.find((b) => b.id === billId);
    setPayForm({
      amount: bill ? bill.outstandingAmount : '',
      paymentMethodId: paymentMethods[0]?.id || '',
      referenceNumber: '',
      paymentDate: new Date().toISOString().slice(0, 10),
      notes: '',
    });
    setPayModalOpen(true);
  };

  const handlePayBillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBillId) {
      showToast('Silakan pilih tagihan faktur yang akan dibayar', 'error');
      return;
    }
    const numAmount = Number(payForm.amount);
    if (!numAmount || numAmount <= 0) {
      showToast('Nominal pembayaran harus lebih dari 0', 'error');
      return;
    }

    const bill = unpaidBills.find((b) => b.id === selectedBillId);
    if (bill && numAmount > bill.outstandingAmount) {
      showToast(`Nominal pembayaran melebihi sisa hutang (${fmtCurrency(bill.outstandingAmount)})`, 'error');
      return;
    }

    setPaySubmitting(true);
    try {
      await api.post(`/procurement/purchase-invoices/${selectedBillId}/pay`, {
        amount: numAmount,
        paymentMethodId: payForm.paymentMethodId || undefined,
        referenceNumber: payForm.referenceNumber || undefined,
        paymentDate: payForm.paymentDate || undefined,
        notes: payForm.notes || undefined,
      });
      showToast(locale === 'id' ? 'Pembayaran hutang vendor berhasil dicatat!' : 'AP payment recorded successfully!', 'success');
      setPayModalOpen(false);
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Gagal mencatat pembayaran hutang', 'error');
    } finally {
      setPaySubmitting(false);
    }
  };

  // Filtered allocations
  const filteredAllocations = allocations.filter((a) => {
    if (methodFilter !== 'ALL') {
      if (a.paymentMethodId !== methodFilter && a.paymentMethod?.name !== methodFilter) return false;
    }
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      (a.purchaseInvoice?.invoiceNumber || '').toLowerCase().includes(q) ||
      (a.purchaseInvoice?.supplier?.name || '').toLowerCase().includes(q) ||
      (a.referenceNumber || '').toLowerCase().includes(q) ||
      (a.notes || '').toLowerCase().includes(q)
    );
  });

  const paginatedAllocations = filteredAllocations.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  // Financial summary metrics
  const totalPaidVolume = allocations.reduce((sum, a) => sum + Number(a.amount || 0), 0);
  const totalOutstandingAP = unpaidBills.reduce((sum, b) => sum + Number(b.outstandingAmount || 0), 0);

  const selectedBillObj = unpaidBills.find((b) => b.id === selectedBillId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <span>{locale === 'id' ? 'Pengadaan & Hutang (AP)' : 'Procurement & Payables'}</span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
              {locale === 'id' ? 'Pembayaran Hutang Supplier' : 'AP Payments'}
            </span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '6px' }}>
            {locale === 'id' ? 'Pembayaran Hutang Supplier (AP Payments)' : 'AP Payment Disbursements'}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
            {locale === 'id'
              ? 'Kelola alokasi pengeluaran pembayaran tagihan supplier, catat pelunasan faktur vendor, dan lakukan pembatalan pembayaran (Void AP).'
              : 'Manage vendor bill payments, allocate payments to AP invoices, and void AP disbursements with supervisor authorization.'}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px' }}>
          <button type="button" className="btn btn-primary" onClick={() => handleOpenPayModal()}>
            ➕ {locale === 'id' ? 'Catat Pembayaran Hutang' : 'Record AP Payment'}
          </button>
          <Link href="/procurement/bills" className="btn btn-secondary">
            📑 {locale === 'id' ? 'Daftar Tagihan Vendor' : 'Vendor Bills'}
          </Link>
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {locale === 'id' ? 'TOTAL PENGELUARAN AP' : 'TOTAL AP DISBURSED'}
          </div>
          <div style={{ fontWeight: 800, fontSize: '20px', color: 'var(--success)' }}>
            {fmtCurrency(totalPaidVolume)}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {allocations.length} {locale === 'id' ? 'transaksi pembayaran dicatat' : 'payment transactions'}
          </div>
        </div>

        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {locale === 'id' ? 'SISA TOTAL HUTANG TERBUKA' : 'TOTAL OPEN AP DEBT'}
          </div>
          <div style={{ fontWeight: 800, fontSize: '20px', color: totalOutstandingAP > 0 ? 'var(--danger)' : 'var(--success)' }}>
            {fmtCurrency(totalOutstandingAP)}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {unpaidBills.length} {locale === 'id' ? 'faktur tagihan belum lunas' : 'unpaid vendor bills'}
          </div>
        </div>

        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {locale === 'id' ? 'METODE PEMBAYARAN AKTIF' : 'PAYMENT METHODS'}
          </div>
          <div style={{ fontWeight: 800, fontSize: '20px', color: 'var(--brand-ocean)' }}>
            {paymentMethods.length} {locale === 'id' ? 'Metode' : 'Methods'}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Bank Transfer, Giro, Kas Tunai
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '240px' }}>
            <input
              type="text"
              placeholder={locale === 'id' ? 'Cari no faktur, supplier, no referensi...' : 'Search bill #, supplier, ref #...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="form-control"
            />
          </div>

          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="form-control"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              style={{ width: 'auto', minWidth: '180px' }}
            >
              <option value="ALL">{locale === 'id' ? '-- Semua Metode Bayar --' : '-- All Methods --'}</option>
              {paymentMethods.map((pm) => (
                <option key={pm.id} value={pm.id}>
                  {pm.name} ({pm.type})
                </option>
              ))}
            </select>

            <button type="button" onClick={loadData} className="btn btn-secondary" title="Refresh">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M23 4v6h-6" />
                <path d="M1 20v-6h6" />
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
              </svg>
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Payments Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table className="table" style={{ margin: 0 }}>
            <thead>
              <tr>
                <th>{locale === 'id' ? 'Tanggal Bayar' : 'Payment Date'}</th>
                <th>{locale === 'id' ? 'No. Tagihan (Bill #)' : 'Bill #'}</th>
                <th>{locale === 'id' ? 'Supplier' : 'Supplier'}</th>
                <th>{locale === 'id' ? 'Metode Pembayaran' : 'Payment Method'}</th>
                <th>{locale === 'id' ? 'No. Referensi' : 'Reference #'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nominal Dibayar' : 'Amount Paid'}</th>
                <th>{locale === 'id' ? 'Catatan' : 'Notes'}</th>
                <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Memuat riwayat pembayaran hutang...' : 'Loading AP payments...'}
                  </td>
                </tr>
              ) : filteredAllocations.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Tidak ada catatan pembayaran hutang.' : 'No AP payment records found.'}
                  </td>
                </tr>
              ) : (
                paginatedAllocations.map((alloc) => (
                  <tr key={alloc.id}>
                    <td>{fmtDate(alloc.allocatedAt)}</td>
                    <td>
                      <Link
                        href={`/procurement/bills`}
                        style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}
                      >
                        {alloc.purchaseInvoice?.invoiceNumber || '-'}
                      </Link>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{alloc.purchaseInvoice?.supplier?.name || '-'}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{alloc.purchaseInvoice?.supplier?.code}</div>
                    </td>
                    <td>
                      <span className="badge badge-info" style={{ fontWeight: 600 }}>
                        {alloc.paymentMethod?.name || (alloc.paymentMethodId ? 'Metode Lain' : '-')}
                      </span>
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                      {alloc.referenceNumber || '-'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--success)', fontSize: '14px' }}>
                      {fmtCurrency(alloc.amount)}
                    </td>
                    <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {alloc.notes || '-'}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        style={{ padding: '2px 8px', fontSize: '11px' }}
                        onClick={() => handleOpenVoidPayment(alloc)}
                        title="Batalkan pembayaran ini dengan PIN Supervisor"
                      >
                        ❌ {locale === 'id' ? 'Batal Bayar' : 'Void'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalItems={filteredAllocations.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="pembayaran hutang"
        />
      </div>

      {/* Record AP Payment Modal */}
      {payModalOpen && (
        <ModalPortal isOpen={payModalOpen} onClose={() => setPayModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '520px' }}>
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
                {locale === 'id' ? 'Catat Pembayaran Hutang Supplier (AP)' : 'Record AP Payment'}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPayModalOpen(false)}
                disabled={paySubmitting}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handlePayBillSubmit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', fontSize: '12px' }}>
                  <span>🏬 Cabang / Outlet Transaksi: <strong>{activeOutlet?.name || '-'}</strong></span>
                  <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>🔒 Otomatis</span>
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Pilih Faktur Tagihan Vendor *' : 'Select Vendor Bill *'}</label>
                  <select
                    className="form-control"
                    value={selectedBillId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedBillId(id);
                      const b = unpaidBills.find((bill) => bill.id === id);
                      if (b) {
                        setPayForm((prev) => ({ ...prev, amount: b.outstandingAmount }));
                      }
                    }}
                    required
                  >
                    <option value="">{locale === 'id' ? '-- Pilih Tagihan Belum Lunas --' : '-- Select Unpaid Bill --'}</option>
                    {unpaidBills
                      .filter((b) => !activeOutlet?.id || activeOutlet.id === 'ALL' || !b.outletId || b.outletId === activeOutlet.id)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.invoiceNumber} - {b.supplier?.name} (Sisa Hutang: {fmtCurrency(b.outstandingAmount)})
                        </option>
                      ))}
                  </select>
                </div>

                {selectedBillObj && (
                  <div className="card" style={{ padding: '12px', background: 'var(--bg-card-hover)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Supplier:</span>
                      <strong>{selectedBillObj.supplier?.name}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Sisa Hutang:</span>
                      <strong style={{ color: 'var(--danger)', fontSize: '15px' }}>{fmtCurrency(selectedBillObj.outstandingAmount)}</strong>
                    </div>
                  </div>
                )}

                <div>
                  <label className="form-label">{locale === 'id' ? 'Nominal Pembayaran (Rp) *' : 'Payment Amount *'}</label>
                  <input
                    type="number"
                    min={1}
                    max={selectedBillObj ? selectedBillObj.outstandingAmount : undefined}
                    step="any"
                    className="form-control"
                    value={payForm.amount}
                    onChange={(e) => setPayForm((prev) => ({ ...prev, amount: parseFloat(e.target.value) || '' }))}
                    required
                  />
                  {selectedBillObj && (
                    <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setPayForm((prev) => ({ ...prev, amount: selectedBillObj.outstandingAmount }))}
                      >
                        {locale === 'id' ? 'Bayar Lunas Penuh' : 'Pay Full'}
                      </button>
                      {selectedBillObj.outstandingAmount > 100000 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setPayForm((prev) => ({ ...prev, amount: Math.round(selectedBillObj.outstandingAmount / 2) }))}
                        >
                          50%
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Metode Pembayaran *' : 'Payment Method *'}</label>
                  <select
                    className="form-control"
                    value={payForm.paymentMethodId}
                    onChange={(e) => setPayForm((prev) => ({ ...prev, paymentMethodId: e.target.value }))}
                    required
                  >
                    <option value="">{locale === 'id' ? '-- Pilih Metode Pembayaran --' : '-- Select Method --'}</option>
                    {paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {pm.name} ({pm.type})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'No. Referensi / Bukti Transfer' : 'Reference #'}</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="TRX-123456"
                    value={payForm.referenceNumber}
                    onChange={(e) => setPayForm((prev) => ({ ...prev, referenceNumber: e.target.value }))}
                  />
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Tanggal Pembayaran' : 'Payment Date'}</label>
                  <input
                    type="date"
                    className="form-control"
                    value={payForm.paymentDate}
                    onChange={(e) => setPayForm((prev) => ({ ...prev, paymentDate: e.target.value }))}
                    required
                  />
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Catatan' : 'Notes'}</label>
                  <input
                    type="text"
                    className="form-control"
                    value={payForm.notes}
                    onChange={(e) => setPayForm((prev) => ({ ...prev, notes: e.target.value }))}
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPayModalOpen(false)}
                  disabled={paySubmitting}
                >
                  {locale === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={paySubmitting || !selectedBillId || !payForm.amount}
                >
                  {paySubmitting ? (locale === 'id' ? 'Memproses...' : 'Processing...') : (locale === 'id' ? 'Konfirmasi Pembayaran AP' : 'Confirm AP Payment')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Modal Void AP Payment */}
      {voidModalOpen && allocationToVoid && (
        <ModalPortal isOpen={voidModalOpen} onClose={() => setVoidModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--danger)' }}>
                {locale === 'id' ? 'Otorisasi Batal Bayar (Void AP Payment)' : 'Void AP Payment Authorization'}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setVoidModalOpen(false)}
                disabled={submittingVoid}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleVoidPaymentSubmit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="card" style={{ padding: '12px', background: 'var(--bg-card-hover)', borderLeft: '4px solid var(--danger)' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '4px' }}>
                    {locale === 'id' ? `Nominal Pembayaran: ${fmtCurrency(allocationToVoid.amount)}` : `Amount: ${fmtCurrency(allocationToVoid.amount)}`}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Faktur: <strong>{allocationToVoid.purchaseInvoice?.invoiceNumber || '-'}</strong> | Supplier: <strong>{allocationToVoid.purchaseInvoice?.supplier?.name}</strong>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '6px' }}>
                    {locale === 'id'
                      ? '⚠️ Pembatalan pembayaran ini akan memulihkan sisa hutang pada tagihan vendor & kartu hutang supplier.'
                      : '⚠️ Voiding this payment will restore the outstanding debt balance.'}
                  </div>
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Supervisor / Otorisator *' : 'Supervisor / Authorizer *'}</label>
                  <select
                    className="form-control"
                    value={voidSupervisorUserId}
                    onChange={(e) => setVoidSupervisorUserId(e.target.value)}
                    required
                  >
                    <option value="">-- {locale === 'id' ? 'Pilih Supervisor yang Otorisasi' : 'Select Authorizing Supervisor'} --</option>
                    {supervisors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.displayName} ({Array.isArray(s.roles) ? s.roles.join(', ') : s.roles || 'Supervisor'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'PIN Supervisor *' : 'Supervisor PIN *'}</label>
                  <input
                    type="password"
                    maxLength={6}
                    placeholder="Masukkan 6 digit PIN"
                    className="form-control"
                    value={voidSupervisorPin}
                    onChange={(e) => setVoidSupervisorPin(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Alasan Batal Bayar *' : 'Reason for Voiding *'}</label>
                  <textarea
                    rows={2}
                    className="form-control"
                    placeholder={locale === 'id' ? 'Contoh: Salah nominal transfer / transaksi bank dibatalkan' : 'Reason...'}
                    value={voidReason}
                    onChange={(e) => setVoidReason(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setVoidModalOpen(false)}
                  disabled={submittingVoid}
                >
                  {locale === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={submittingVoid || !voidSupervisorPin.trim() || !voidReason.trim()}
                >
                  {submittingVoid ? (locale === 'id' ? 'Membatalkan...' : 'Voiding...') : (locale === 'id' ? 'Konfirmasi Batal Bayar' : 'Confirm Void Payment')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}

export default function ProcurementPaymentsPage() {
  return (
    <Suspense fallback={<div style={{ padding: '20px' }}>Memuat riwayat pembayaran hutang...</div>}>
      <ProcurementPaymentsContent />
    </Suspense>
  );
}
