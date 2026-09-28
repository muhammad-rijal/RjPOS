'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useI18n } from '../../../lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { getApiUrl, getAuthHeaders } from '@/lib/api';

interface CustomerDebtItem {
  id: string;
  customerId: string;
  salesInvoiceId: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate?: string;
  status: 'OPEN' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE';
  customer?: {
    id: string;
    code: string;
    name: string;
    phone?: string;
  };
  salesInvoice?: {
    id: string;
    invoiceNumber: string;
    invoiceDate: string;
    totalAmount: number;
  };
}

export default function DebtsPage() {
  const { t, locale } = useI18n();
  const { activeOutlet } = useAuth();
  const searchParams = useSearchParams();
  const initialCustomerId = searchParams.get('customerId') || '';

  const [debts, setDebts] = useState<CustomerDebtItem[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomerId);
  const [tableSearch, setTableSearch] = useState('');
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Allocate Payment Modal State
  const [allocateModalOpen, setAllocateModalOpen] = useState(false);
  const [allocCustomerId, setAllocCustomerId] = useState('');
  const [allocAmount, setAllocAmount] = useState<number>(0);
  const [allocPaymentMethodId, setAllocPaymentMethodId] = useState('');
  const [allocRefNumber, setAllocRefNumber] = useState('');
  const [allocNotes, setAllocNotes] = useState('');
  const [allocInvoices, setAllocInvoices] = useState<{ debtId: string; invoiceId: string; invoiceNumber: string; remaining: number; allocated: number }[]>([]);
  const [isSubmittingAlloc, setIsSubmittingAlloc] = useState(false);

  // Consolidated Billing Modal State
  const [billingModalOpen, setBillingModalOpen] = useState(false);
  const [billingCustomerId, setBillingCustomerId] = useState('');
  const [billingDueDate, setBillingDueDate] = useState('');
  const [billingNotes, setBillingNotes] = useState('');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [isSubmittingBilling, setIsSubmittingBilling] = useState(false);
  const latestReqIdRef = useRef(0);

  const loadData = async () => {
    const reqId = ++latestReqIdRef.current;
    setLoading(true);
    try {
      const headers = getAuthHeaders();
      const url = selectedCustomerId
        ? getApiUrl(`/finance/ar/debts?customerId=${selectedCustomerId}`)
        : getApiUrl('/finance/ar/debts');

      const [debtsRes, custRes, pmRes] = await Promise.all([
        fetch(url, { headers }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        fetch(getApiUrl('/contacts/customers'), { headers }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        fetch(getApiUrl('/company/settings/payment-methods'), { headers }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      ]);

      if (reqId === latestReqIdRef.current) {
        setDebts(Array.isArray(debtsRes) ? debtsRes : debtsRes.data || []);
        setCustomers(Array.isArray(custRes) ? custRes : custRes.data || []);
        const pmList = Array.isArray(pmRes) ? pmRes : [];
        setPaymentMethods(pmList);
        if (pmList.length > 0) setAllocPaymentMethodId(pmList[0].id);
      }
    } catch (e) {
      if (reqId === latestReqIdRef.current) {
        console.error('Failed to load debts:', e);
      }
    } finally {
      if (reqId === latestReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedCustomerId]);

  useEffect(() => {
    const handleOutletChanged = () => {
      setAllocateModalOpen(false);
      setBillingModalOpen(false);
      setSelectedInvoiceIds([]);
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const openAllocateModal = (cust?: any) => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      setToastMsg({
        text: locale === 'id' ? 'Silakan pilih spesifik outlet pada header (bukan Semua Outlet) sebelum melakukan pembayaran piutang.' : 'Please select a specific active outlet in header before paying debt.',
        type: 'error',
      });
      return;
    }

    const cId = cust?.id || selectedCustomerId || (customers[0]?.id || '');
    setAllocCustomerId(cId);

    // Filter open debts for this customer strictly in active outlet
    const openDebtsForCust = debts.filter((d) => {
      if (d.customerId !== cId || d.remainingAmount <= 0) return false;
      if (activeOutlet && activeOutlet.id && activeOutlet.id !== 'ALL') {
        const invOutletId = (d.salesInvoice as any)?.outletId || (d.salesInvoice as any)?.outlet?.id;
        if (invOutletId && invOutletId !== activeOutlet.id) return false;
      }
      return true;
    });

    if (openDebtsForCust.length === 0) {
      setToastMsg({
        text: locale === 'id'
          ? `Pelanggan ini tidak memiliki tagihan piutang di outlet ${activeOutlet?.name || 'aktif'}. Silakan aktifkan outlet asal faktur pada header untuk memproses pembayaran.`
          : `This customer has no open invoices in ${activeOutlet?.name || 'active outlet'}. Please switch active outlet in the header to pay.`,
        type: 'error',
      });
      return;
    }

    const invoiceRows = openDebtsForCust.map((d) => ({
      debtId: d.id,
      invoiceId: d.salesInvoiceId,
      invoiceNumber: d.salesInvoice?.invoiceNumber || 'INV',
      remaining: d.remainingAmount,
      allocated: 0,
    }));

    const totalRemaining = invoiceRows.reduce((a, b) => a + b.remaining, 0);
    setAllocAmount(totalRemaining);
    setAllocInvoices(invoiceRows);
    setAllocRefNumber(`PAY-${Date.now().toString().slice(-6)}`);
    setAllocNotes('Pelunasan piutang faktur');

    // Default auto allocate FIFO
    let rem = totalRemaining;
    const autoAlloc = invoiceRows.map((row) => {
      const take = Math.min(row.remaining, rem);
      rem -= take;
      return { ...row, allocated: take };
    });
    setAllocInvoices(autoAlloc);

    setAllocateModalOpen(true);
  };

  const handleAutoFifo = () => {
    let budget = allocAmount;
    const autoAlloc = allocInvoices.map((row) => {
      const take = Math.min(row.remaining, Math.max(0, budget));
      budget -= take;
      return { ...row, allocated: take };
    });
    setAllocInvoices(autoAlloc);
  };

  const handleSaveAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocCustomerId) return;

    const allocationsToSubmit = allocInvoices
      .filter((l) => l.allocated > 0)
      .map((l) => ({
        invoiceId: l.invoiceId,
        salesInvoiceId: l.invoiceId,
        amount: l.allocated,
      }));

    if (allocationsToSubmit.length === 0) {
      setToastMsg({ text: 'Tidak ada nominal alokasi yang diinput.', type: 'error' });
      return;
    }

    setIsSubmittingAlloc(true);
    try {
      const payload = {
        customerId: allocCustomerId,
        paymentMethodId: allocPaymentMethodId || undefined,
        totalAmount: allocAmount,
        paymentDate: new Date().toISOString(),
        referenceNumber: allocRefNumber,
        notes: allocNotes,
        allocations: allocationsToSubmit,
      };

      const res = await fetch(getApiUrl('/finance/ar/allocate-payment'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || 'Gagal menyimpan alokasi pembayaran');
      }

      setAllocateModalOpen(false);
      setToastMsg({ text: 'Alokasi pembayaran multi-invoice berhasil diproses!', type: 'success' });
      await loadData();
    } catch (err: any) {
      setToastMsg({ text: err.message || 'Gagal menyimpan', type: 'error' });
    } finally {
      setIsSubmittingAlloc(false);
    }
  };

  const handleSaveConsolidatedBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billingCustomerId || selectedInvoiceIds.length < 2) {
      setToastMsg({ text: 'Pilih minimal 2 invoice untuk digabungkan ke tagihan konsolidasi.', type: 'error' });
      return;
    }

    setIsSubmittingBilling(true);
    try {
      const payload = {
        customerId: billingCustomerId,
        salesInvoiceIds: selectedInvoiceIds,
        dueDate: billingDueDate ? new Date(billingDueDate).toISOString() : undefined,
        notes: billingNotes,
      };

      const res = await fetch(getApiUrl('/finance/consolidated-billings'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || 'Gagal membuat tagihan konsolidasi');
      }

      setBillingModalOpen(false);
      setToastMsg({ text: 'Tagihan konsolidasi berhasil diterbitkan!', type: 'success' });
      await loadData();
    } catch (err: any) {
      setToastMsg({ text: err.message || 'Gagal membuat tagihan', type: 'error' });
    } finally {
      setIsSubmittingBilling(false);
    }
  };

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const filteredDebts = debts.filter((d) => {
    if (!tableSearch.trim()) return true;
    const q = tableSearch.toLowerCase();
    const invNo = (d.salesInvoice?.invoiceNumber || '').toLowerCase();
    const custName = (d.customer?.name || '').toLowerCase();
    return invNo.includes(q) || custName.includes(q);
  });

  const totalPages = Math.max(1, Math.ceil(filteredDebts.length / pageSize));
  const paginatedDebts = filteredDebts.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const totalOutstanding = filteredDebts.reduce((a, b) => a + (b.remainingAmount || 0), 0);

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Header Banner */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Link href="/finance/ar-aging" style={{ color: 'var(--text-muted)', fontSize: '13px', textDecoration: 'none' }}>
              &larr; Kembali ke Matriks Aging
            </Link>
          </div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-main)', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>🧾</span> {t('finance.debtsTitle')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            {t('finance.debtsSubtitle')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setBillingCustomerId(selectedCustomerId || (customers[0]?.id || ''));
              setSelectedInvoiceIds([]);
              setBillingDueDate(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
              setBillingNotes('Tagihan gabungan periode berjalan');
              setBillingModalOpen(true);
            }}
          >
            📑 {t('finance.consolidatedBilling')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openAllocateModal()}
          >
            💳 {t('finance.allocatePayment')}
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className={`alert ${toastMsg.type === 'success' ? 'alert-success' : 'alert-danger'}`} style={{ marginBottom: '16px' }}>
          {toastMsg.text}
        </div>
      )}

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', flex: '1 1 500px' }}>
            <div style={{ flex: '1 1 220px' }}>
              <input
                type="text"
                className="form-input"
                placeholder="🔍 Cari nomor invoice, nama pelanggan..."
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                style={{ height: '36px' }}
              />
            </div>
            <div style={{ width: '260px' }}>
              <SearchableSelect
                options={[
                  { value: '', label: 'Semua Pelanggan' },
                  ...customers.map((c) => ({ value: c.id, label: `👤 ${c.name}`, subLabel: c.phone || c.code })),
                ]}
                value={selectedCustomerId}
                onChange={(val) => setSelectedCustomerId(val)}
                placeholder={locale === 'id' ? '-- Filter Pelanggan --' : '-- Filter Customer --'}
              />
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              Total Tertunggak: <strong style={{ color: 'var(--brand-ocean)' }}>Rp {totalOutstanding.toLocaleString('id-ID')}</strong>
            </span>
            <button type="button" onClick={loadData} className="btn btn-secondary btn-sm" style={{ height: '36px' }}>
              🔄 Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Debts Table */}
      <div className="card">
        <div className="table-responsive" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ minWidth: '950px', fontSize: '13px' }}>
            <thead>
              <tr>
                <th>{locale === 'id' ? 'No. Invoice Penjualan' : 'Sales Invoice No.'}</th>
                <th>{locale === 'id' ? 'Nama Pelanggan' : 'Customer Name'}</th>
                <th>{locale === 'id' ? 'Tgl Invoice' : 'Invoice Date'}</th>
                <th>{locale === 'id' ? 'Jatuh Tempo' : 'Due Date'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tagihan' : 'Total Amount'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sudah Dibayar' : 'Amount Paid'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Piutang' : 'Remaining Balance'}</th>
                <th>{locale === 'id' ? 'Status' : 'Status'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    Memuat daftar piutang faktur...
                  </td>
                </tr>
              ) : filteredDebts.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    Tidak ada piutang terbuka atau belum lunas.
                  </td>
                </tr>
              ) : (
                paginatedDebts.map((d) => {
                  const invDate = d.salesInvoice?.invoiceDate
                    ? new Date(d.salesInvoice.invoiceDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')
                    : '-';
                  const dueDateStr = d.dueDate
                    ? new Date(d.dueDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')
                    : '-';

                  return (
                    <tr key={d.id}>
                      <td>
                        <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                          {d.salesInvoice?.invoiceNumber || 'INV'}
                        </strong>
                      </td>
                      <td>
                        <strong>{d.customer?.name || 'Pelanggan'}</strong>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{d.customer?.phone || d.customer?.code}</div>
                      </td>
                      <td>{invDate}</td>
                      <td>
                        <span style={{ color: d.status === 'OVERDUE' ? 'var(--color-danger)' : undefined, fontWeight: d.status === 'OVERDUE' ? 700 : 400 }}>
                          {dueDateStr}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>Rp {d.totalAmount.toLocaleString('id-ID')}</td>
                      <td style={{ textAlign: 'right', color: 'var(--color-success)' }}>Rp {d.paidAmount.toLocaleString('id-ID')}</td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)' }}>
                        Rp {d.remainingAmount.toLocaleString('id-ID')}
                      </td>
                      <td>
                        {d.status === 'OVERDUE' ? (
                          <span className="badge badge-danger">{locale === 'id' ? 'Jatuh Tempo' : 'Overdue'}</span>
                        ) : d.status === 'PARTIALLY_PAID' ? (
                          <span className="badge badge-warning">Sebagian</span>
                        ) : (
                          <span className="badge badge-primary">Belum Lunas</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-xs"
                          onClick={() => openAllocateModal(d.customer)}
                        >
                          Bayar Faktur →
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '12px 16px',
            borderTop: '1px solid var(--border-subtle)',
            flexWrap: 'wrap',
            gap: '12px',
            fontSize: '13px',
            color: 'var(--text-muted)',
          }}
        >
          <div>
            Menampilkan {filteredDebts.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} -{' '}
            {Math.min(currentPage * pageSize, filteredDebts.length)} dari {filteredDebts.length} piutang invoice
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
            >
              &larr; Sebelumnya
            </button>
            <span style={{ fontWeight: 600, color: 'var(--text-main)', padding: '0 4px' }}>
              {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
            >
              Selanjutnya &rarr;
            </button>
          </div>
        </div>
      </div>

      {/* Modal: Multi-Invoice Payment Allocation */}
      <ModalPortal isOpen={allocateModalOpen} onClose={() => setAllocateModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '850px', width: '96vw' }}>
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 800 }}>💳 {t('finance.allocatePayment')}</h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Catat penerimaan pembayaran customer dan distribusikan nominalnya ke beberapa invoice terbuka.
              </p>
            </div>
            <button type="button" onClick={() => setAllocateModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          <form onSubmit={handleSaveAllocation}>
            <div className="grid-2" style={{ gap: '14px', marginBottom: '14px' }}>
              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Pelanggan Penerima Pembayaran *' : 'Paying Customer *'}</label>
                <SearchableSelect
                  options={customers.map((c) => ({ value: c.id, label: `👤 ${c.name}` }))}
                  value={allocCustomerId}
                  onChange={(val) => {
                    setAllocCustomerId(val);
                    const openDebtsForCust = debts.filter((d) => d.customerId === val && d.remainingAmount > 0);
                    const rows = openDebtsForCust.map((d) => ({
                      debtId: d.id,
                      invoiceId: d.salesInvoiceId,
                      invoiceNumber: d.salesInvoice?.invoiceNumber || 'INV',
                      remaining: d.remainingAmount,
                      allocated: 0,
                    }));
                    setAllocInvoices(rows);
                  }}
                  placeholder={locale === 'id' ? '-- Pilih Pelanggan --' : '-- Select Customer --'}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Metode Pembayaran</label>
                <select
                  className="form-select"
                  value={allocPaymentMethodId}
                  onChange={(e) => setAllocPaymentMethodId(e.target.value)}
                >
                  {paymentMethods.map((pm) => (
                    <option key={pm.id} value={pm.id}>
                      {pm.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid-2" style={{ gap: '14px', marginBottom: '14px' }}>
              <div className="form-group">
                <label className="form-label">Total Uang Diterima (Rp) *</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="number"
                    min="1"
                    className="form-input"
                    value={allocAmount}
                    onChange={(e) => setAllocAmount(parseFloat(e.target.value) || 0)}
                    style={{ fontWeight: 800, fontSize: '15px' }}
                    required
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleAutoFifo}
                    title="Alokasikan otomatis dari invoice tertua"
                  >
                    ⚡ {t('finance.autoFifo')}
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">No. Referensi / Bukti Transfer</label>
                <input
                  type="text"
                  className="form-input"
                  value={allocRefNumber}
                  onChange={(e) => setAllocRefNumber(e.target.value)}
                />
              </div>
            </div>

            {/* Invoices Allocation Matrix */}
            <div style={{ marginBottom: '16px' }}>
              <h4 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '8px' }}>
                Faktur / Invoice Terbuka yang Dialokasikan:
              </h4>
              <div className="table-responsive" style={{ maxHeight: '240px', overflowY: 'auto' }}>
                <table className="data-table" style={{ fontSize: '12px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'No. Faktur' : 'Invoice No.'}</th>
                      <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Tagihan' : 'Outstanding'}</th>
                      <th style={{ textAlign: 'right', width: '160px' }}>{locale === 'id' ? 'Nominal Alokasi (Rp)' : 'Allocation Amount (Rp)'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={3} style={{ textAlign: 'center', padding: '16px', color: 'var(--text-muted)' }}>
                          Tidak ada faktur tertunggak untuk pelanggan ini.
                        </td>
                      </tr>
                    ) : (
                      allocInvoices.map((row, idx) => (
                        <tr key={row.debtId}>
                          <td><strong>{row.invoiceNumber}</strong></td>
                          <td style={{ textAlign: 'right' }}>Rp {row.remaining.toLocaleString('id-ID')}</td>
                          <td style={{ textAlign: 'right' }}>
                            <input
                              type="number"
                              min="0"
                              max={row.remaining}
                              className="form-input form-input-sm"
                              style={{ width: '140px', fontWeight: 700, textAlign: 'right' }}
                              value={row.allocated}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                const updated = allocInvoices.map((inv, i) =>
                                  i === idx ? { ...inv, allocated: val } : inv
                                );
                                setAllocInvoices(updated);
                              }}
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAllocateModalOpen(false)}
                disabled={isSubmittingAlloc}
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmittingAlloc || allocInvoices.length === 0}
              >
                {isSubmittingAlloc ? 'Memproses Alokasi...' : '✓ Simpan & Alokasikan Pembayaran'}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Consolidated Billing Creator */}
      <ModalPortal isOpen={billingModalOpen} onClose={() => setBillingModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '750px', width: '96vw' }}>
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 800 }}>📑 {t('finance.consolidatedBilling')}</h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Gabungkan beberapa tagihan faktur terpisah menjadi satu lembar penagihan konsolidasi resmi.
              </p>
            </div>
            <button type="button" onClick={() => setBillingModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          <form onSubmit={handleSaveConsolidatedBilling}>
            <div className="grid-2" style={{ gap: '14px', marginBottom: '14px' }}>
              <div className="form-group">
                <label className="form-label">Pelanggan yang Ditagih *</label>
                <SearchableSelect
                  options={customers.map((c) => ({ value: c.id, label: `👤 ${c.name}` }))}
                  value={billingCustomerId}
                  onChange={(val) => {
                    setBillingCustomerId(val);
                    setSelectedInvoiceIds([]);
                  }}
                  placeholder="-- Pilih Pelanggan --"
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Tanggal Jatuh Tempo Penagihan</label>
                <input
                  type="date"
                  className="form-input"
                  value={billingDueDate}
                  onChange={(e) => setBillingDueDate(e.target.value)}
                />
              </div>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label className="form-label">Pilih Faktur yang Ingin Digabungkan (Minimal 2):</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '200px', overflowY: 'auto', padding: '8px', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                {debts
                  .filter((d) => d.customerId === billingCustomerId && d.remainingAmount > 0)
                  .map((d) => {
                    const checked = selectedInvoiceIds.includes(d.salesInvoiceId);
                    return (
                      <label key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', background: checked ? 'var(--color-primary-subtle)' : 'var(--bg-surface)', borderRadius: '4px', cursor: 'pointer' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedInvoiceIds([...selectedInvoiceIds, d.salesInvoiceId]);
                              } else {
                                setSelectedInvoiceIds(selectedInvoiceIds.filter((id) => id !== d.salesInvoiceId));
                              }
                            }}
                          />
                          <span style={{ fontWeight: 600 }}>{d.salesInvoice?.invoiceNumber || 'INV'}</span>
                        </div>
                        <span style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}>
                          Rp {d.remainingAmount.toLocaleString('id-ID')}
                        </span>
                      </label>
                    );
                  })}
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label className="form-label">Catatan Lembar Penagihan</label>
              <input
                type="text"
                className="form-input"
                placeholder="Keterangan tagihan konsolidasi..."
                value={billingNotes}
                onChange={(e) => setBillingNotes(e.target.value)}
              />
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setBillingModalOpen(false)}
                disabled={isSubmittingBilling}
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmittingBilling || selectedInvoiceIds.length < 2}
              >
                {isSubmittingBilling ? 'Menerbitkan...' : '✓ Terbitkan Tagihan Konsolidasi'}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>
    </div>
  );
}
