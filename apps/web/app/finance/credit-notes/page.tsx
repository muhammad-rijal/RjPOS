'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Pagination } from '@/components/common/Pagination';

interface CreditNoteItem {
  id: string;
  creditNoteNumber: string;
  creditDate: string;
  customerId: string;
  salesInvoiceId?: string;
  salesInvoice?: {
    id: string;
    invoiceNumber: string;
    salesOrderId?: string;
    salesOrder?: { id: string; orderNumber: string };
  };
  reason: string;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  appliedAmount: number;
  remainingAmount: number;
  status: 'DRAFT' | 'APPROVED' | 'PARTIALLY_APPLIED' | 'FULLY_APPLIED' | 'CANCELLED';
  notes?: string;
  customer?: {
    id: string;
    code: string;
    name: string;
    phone?: string;
  };
}

export default function CreditNotesPage() {
  const { locale } = useI18n();
  const { activeOutlet } = useAuth();
  const [creditNotes, setCreditNotes] = useState<CreditNoteItem[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Pagination
  const [tableSearch, setTableSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Issue Credit Note Modal
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issueCustomerId, setIssueCustomerId] = useState('');
  const [issueOutletId, setIssueOutletId] = useState('');
  const [issueSalesInvoiceId, setIssueSalesInvoiceId] = useState('');
  const [issueReason, setIssueReason] = useState('Retur Barang / Koreksi Faktur');
  const [issueNotes, setIssueNotes] = useState('');
  const [issueSupervisorPin, setIssueSupervisorPin] = useState('');
  const [issueLines, setIssueLines] = useState<{ description: string; quantity: number; unitPrice: number; subtotal: number }[]>([
    { description: 'Kompensasi retur barang / koreksi harga faktur', quantity: 1, unitPrice: 50000, subtotal: 50000 },
  ]);
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);

  // Approve Modal
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [targetApproveCn, setTargetApproveCn] = useState<CreditNoteItem | null>(null);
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
      const [cnRes, custRes, outRes, invRes] = await Promise.all([
        api.get<CreditNoteItem[]>('/finance/credit-notes').catch(() => []),
        api.get<any[]>('/contacts/customers').catch(() => []),
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<any[]>('/pos/invoices').catch(() => []),
      ]);

      if (reqId === latestReqIdRef.current) {
        setCreditNotes(Array.isArray(cnRes) ? cnRes : (cnRes as any)?.data || []);
        const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.data || [];
        const outList = Array.isArray(outRes) ? outRes : (outRes as any)?.data || [];
        const invList = Array.isArray(invRes) ? invRes : (invRes as any)?.data || [];

        setCustomers(custList);
        setOutlets(outList);
        setInvoices(invList);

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
  }, []);

  useEffect(() => {
    const handleOutletChanged = () => {
      setIssueModalOpen(false);
      setApproveModalOpen(false);
      setApplyModalOpen(false);
      setTargetApproveCn(null);
      setTargetApplyCn(null);
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const handleSaveIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueCustomerId || !issueOutletId) {
      showToast('Pilih pelanggan dan outlet penerbit', 'error');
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
        lines: issueLines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
        })),
      };

      await api.post('/finance/credit-notes', payload);

      setIssueModalOpen(false);
      showToast('Nota Kredit (Credit Note) berhasil diterbitkan!', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menyimpan Credit Note', 'error');
    } finally {
      setIsSubmittingIssue(false);
    }
  };

  const handleApproveCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetApproveCn) return;

    setIsApproving(true);
    try {
      await api.post(`/finance/credit-notes/${targetApproveCn.id}/approve`, {
        supervisorPin: supervisorPin || undefined,
      });

      setApproveModalOpen(false);
      showToast(`Nota Kredit #${targetApproveCn.creditNoteNumber} berhasil disetujui (APPROVED)!`, 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Gagal menyetujui Nota Kredit', 'error');
    } finally {
      setIsApproving(false);
    }
  };

  const openApplyModal = async (cn: CreditNoteItem) => {
    setTargetApplyCn(cn);
    setApplyAmount(cn.remainingAmount);
    setApplyInvoiceId('');
    setOpenInvoices([]);
    setApplyModalOpen(true);

    try {
      const debts: any = await api.get(`/finance/ar/debts?customerId=${cn.customerId}`);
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

  const handleApplyCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetApplyCn || !applyInvoiceId) {
      showToast('Pilih faktur yang akan dipotongkan saldo kredit', 'error');
      return;
    }

    setIsApplying(true);
    try {
      await api.post(`/finance/credit-notes/${targetApplyCn.id}/apply`, {
        salesInvoiceId: applyInvoiceId,
        amount: applyAmount,
      });

      setApplyModalOpen(false);
      showToast('Nota Kredit berhasil dipotongkan ke faktur penjualan!', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Gagal memotongkan ke faktur', 'error');
    } finally {
      setIsApplying(false);
    }
  };

  const filteredCreditNotes = creditNotes.filter((cn) => {
    if (statusFilter !== 'ALL' && cn.status !== statusFilter) return false;
    if (!tableSearch.trim()) return true;
    const q = tableSearch.toLowerCase();
    const cnNo = cn.creditNoteNumber.toLowerCase();
    const custName = (cn.customer?.name || '').toLowerCase();
    const invNo = (cn.salesInvoice?.invoiceNumber || '').toLowerCase();
    const soNo = (cn.salesInvoice?.salesOrder?.orderNumber || '').toLowerCase();
    return cnNo.includes(q) || custName.includes(q) || invNo.includes(q) || soNo.includes(q);
  });

  const paginatedCreditNotes = filteredCreditNotes.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const getStatusBadge = (status: CreditNoteItem['status']) => {
    switch (status) {
      case 'APPROVED':
        return <span className="badge badge-success">✓ Disetujui (Aktif)</span>;
      case 'DRAFT':
        return <span className="badge badge-neutral">Draft</span>;
      case 'PARTIALLY_APPLIED':
        return <span className="badge badge-warning">Terpakai Sebagian</span>;
      case 'FULLY_APPLIED':
        return <span className="badge badge-primary">Lunas / Terpakai</span>;
      case 'CANCELLED':
        return <span className="badge badge-danger">Dibatalkan</span>;
      default:
        return <span className="badge badge-neutral">{status}</span>;
    }
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const fmtCurrency = (v: number) => `Rp ${Number(v || 0).toLocaleString(currencyLocale)}`;
  const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'medium' }) : '-';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Toast Notification */}
      {toastMsg && (
        <div
          className={`alert ${toastMsg.type === 'success' ? 'alert-success' : 'alert-danger'}`}
          style={{ position: 'fixed', top: '16px', right: '16px', zIndex: 1000001, minWidth: '280px', boxShadow: 'var(--shadow-lg)' }}
        >
          {toastMsg.text}
        </div>
      )}

      {/* Header */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <Link href="/finance/ar-aging" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
              Keuangan & Piutang (AR)
            </Link>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>Credit Notes</span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '6px' }}>{locale === 'id' ? 'Nota Kredit Pelanggan (Credit Notes)' : 'Customer Credit Notes'}</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
            Penerbitan memo kredit untuk retur penjualan, koreksi faktur, serta pemotongan saldo piutang pelanggan.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setIssueCustomerId(customers[0]?.id || '');
              setIssueModalOpen(true);
            }}
          >
            + Terbitkan Nota Kredit
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <div style={{ flex: '1 1 280px', maxWidth: '400px' }}>
            <input
              type="text"
              placeholder="🔍 Cari nomor Credit Note, nama pelanggan, no. faktur..."
              value={tableSearch}
              onChange={(e) => {
                setTableSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="form-control"
            />
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: '4px' }}>
              {['ALL', 'APPROVED', 'DRAFT', 'FULLY_APPLIED'].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => {
                    setStatusFilter(st);
                    setCurrentPage(1);
                  }}
                >
                  {st === 'ALL' ? 'Semua' : st}
                </button>
              ))}
            </div>

            <button type="button" onClick={loadData} className="btn btn-secondary btn-sm" title="Refresh">
              🔄 Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Credit Notes Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>{locale === 'id' ? 'No. Credit Note' : 'Credit Note No.'}</th>
                <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                <th>{locale === 'id' ? 'No. Faktur Terkait' : 'Linked Invoice #'}</th>
                <th>{locale === 'id' ? 'Tanggal' : 'Date'}</th>
                <th>{locale === 'id' ? 'Alasan' : 'Reason'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai Kredit' : 'Total Credit Value'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sudah Digunakan' : 'Amount Used'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Saldo' : 'Remaining Balance'}</th>
                <th>{locale === 'id' ? 'Status' : 'Status'}</th>
                <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    Memuat daftar Nota Kredit...
                  </td>
                </tr>
              ) : filteredCreditNotes.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    Belum ada Nota Kredit yang diterbitkan.
                  </td>
                </tr>
              ) : (
                paginatedCreditNotes.map((cn) => (
                  <tr key={cn.id}>
                    <td>
                      <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                        {cn.creditNoteNumber}
                      </strong>
                    </td>
                    <td>
                      <strong>{cn.customer?.name || 'Pelanggan'}</strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {cn.customer?.code || cn.customer?.phone}
                      </div>
                    </td>
                    <td>
                      {cn.salesInvoice ? (
                        <div>
                          <strong style={{ color: 'var(--text-main)', fontFamily: 'var(--font-mono)' }}>
                            {cn.salesInvoice.invoiceNumber}
                          </strong>
                          {cn.salesInvoice.salesOrder && (
                            <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                              SO: {cn.salesInvoice.salesOrder.orderNumber}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>-</span>
                      )}
                    </td>
                    <td>{fmtDate(cn.creditDate)}</td>
                    <td style={{ maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {cn.reason}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(cn.totalAmount)}</td>
                    <td style={{ textAlign: 'right', color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>
                      {fmtCurrency(cn.appliedAmount)}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                      {fmtCurrency(cn.remainingAmount)}
                    </td>
                    <td>{getStatusBadge(cn.status)}</td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                        {cn.status === 'DRAFT' && (
                          <button
                            type="button"
                            className="btn btn-primary btn-xs"
                            onClick={() => {
                              setTargetApproveCn(cn);
                              setSupervisorPin('');
                              setApproveModalOpen(true);
                            }}
                          >
                            ✓ Approve
                          </button>
                        )}
                        {(cn.status === 'APPROVED' || cn.status === 'PARTIALLY_APPLIED') && cn.remainingAmount > 0 && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() => openApplyModal(cn)}
                          >
                            Potong Faktur →
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Reusable Standardized Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredCreditNotes.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="Credit Note"
        />
      </div>

      {/* Modal: Issue Credit Note */}
      {issueModalOpen && (
        <ModalPortal isOpen={issueModalOpen} onClose={() => setIssueModalOpen(false)}>
          <div className="card" style={{ maxWidth: '680px', width: '96vw', padding: '24px', boxShadow: 'var(--shadow-xl)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700 }}>📝 Terbitkan Nota Kredit (Credit Note)</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Memo kredit untuk retur barang, diskon susulan, atau koreksi tagihan faktur.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setIssueModalOpen(false)}
                disabled={isSubmittingIssue}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveIssue} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">{locale === 'id' ? 'Pelanggan Penerima Kredit *' : 'Credited Customer *'}</label>
                  <SearchableSelect
                    options={customers.map((c) => ({ value: c.id, label: `${c.name} (${c.code || 'CUST'})` }))}
                    value={issueCustomerId}
                    onChange={(val) => setIssueCustomerId(val)}
                    placeholder="-- Pilih Pelanggan --"
                    required
                  />
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Outlet Cabang Penerbit *</label>
                  <select
                    className="form-control"
                    value={issueOutletId}
                    onChange={(e) => setIssueOutletId(e.target.value)}
                  >
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Hubungkan ke Faktur Penjualan (Opsional)</label>
                <select
                  className="form-control"
                  value={issueSalesInvoiceId}
                  onChange={(e) => setIssueSalesInvoiceId(e.target.value)}
                >
                  <option value="">-- Tanpa Relasi Faktur Spesifik --</option>
                  {invoices
                    .filter((inv) => !issueCustomerId || inv.customerId === issueCustomerId)
                    .map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceNumber} - Sisa Tagihan: {fmtCurrency(inv.outstandingAmount || inv.totalAmount)}
                      </option>
                    ))}
                </select>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Pilih faktur jika Credit Note ini dimaksudkan untuk membatalkan/mengkreditkan faktur penjualan tertentu.
                </span>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Alasan Penerbitan *</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Contoh: Retur barang rusak / Diskon koreksi harga faktur"
                  value={issueReason}
                  onChange={(e) => setIssueReason(e.target.value)}
                  required
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Catatan Tambahan (Opsional)</label>
                <textarea
                  rows={2}
                  className="form-control"
                  placeholder="Catatan tambahan untuk dokumen nota kredit..."
                  value={issueNotes}
                  onChange={(e) => setIssueNotes(e.target.value)}
                />
              </div>

              <div>
                <label className="form-label">Rincian Nilai Kredit</label>
                <table className="data-table" style={{ width: '100%', marginTop: '6px' }}>
                  <thead>
                    <tr>
                      <th>{locale === 'id' ? 'Deskripsi Item / Alasan' : 'Item Description / Reason'}</th>
                      <th style={{ width: '80px', textAlign: 'center' }}>{locale === 'id' ? 'Qty' : 'Qty'}</th>
                      <th style={{ width: '130px', textAlign: 'right' }}>{locale === 'id' ? 'Nilai Satuan' : 'Unit Value'}</th>
                      <th style={{ width: '130px', textAlign: 'right' }}>{locale === 'id' ? 'Subtotal' : 'Subtotal'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {issueLines.map((line, idx) => (
                      <tr key={idx}>
                        <td>
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            value={line.description}
                            onChange={(e) => {
                              const val = e.target.value;
                              setIssueLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, description: val } : l)),
                              );
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1}
                            className="form-control form-control-sm"
                            style={{ textAlign: 'center' }}
                            value={line.quantity}
                            onChange={(e) => {
                              const qty = Math.max(1, Number(e.target.value) || 1);
                              setIssueLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, quantity: qty, subtotal: qty * l.unitPrice } : l)),
                              );
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={0}
                            className="form-control form-control-sm"
                            style={{ textAlign: 'right' }}
                            value={line.unitPrice}
                            onChange={(e) => {
                              const pr = Math.max(0, Number(e.target.value) || 0);
                              setIssueLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, unitPrice: pr, subtotal: l.quantity * pr } : l)),
                              );
                            }}
                          />
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                          {fmtCurrency(line.subtotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">PIN Supervisor untuk Langsung Approve (Opsional)</label>
                <input
                  type="password"
                  className="form-control"
                  placeholder="Masukkan PIN Supervisor agar langsung APPROVED"
                  value={issueSupervisorPin}
                  onChange={(e) => setIssueSupervisorPin(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setIssueModalOpen(false)}
                  disabled={isSubmittingIssue}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={isSubmittingIssue}>
                  {isSubmittingIssue ? 'Menerbitkan...' : 'Terbitkan Nota Kredit'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Approve Modal */}
      {approveModalOpen && targetApproveCn && (
        <ModalPortal isOpen={approveModalOpen} onClose={() => setApproveModalOpen(false)}>
          <div className="card" style={{ maxWidth: '450px', width: '96vw', padding: '24px', boxShadow: 'var(--shadow-xl)' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>
              Persetujuan Nota Kredit #{targetApproveCn.creditNoteNumber}
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Persetujuan supervisor diperlukan untuk mengaktifkan saldo kredit sebesar{' '}
              <strong>{fmtCurrency(targetApproveCn.totalAmount)}</strong> kepada pelanggan{' '}
              <strong>{targetApproveCn.customer?.name}</strong>.
            </p>
            <form onSubmit={handleApproveCreditNote} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">PIN Otorisasi Supervisor *</label>
                <input
                  type="password"
                  className="form-control"
                  placeholder="Masukkan PIN Supervisor"
                  value={supervisorPin}
                  onChange={(e) => setSupervisorPin(e.target.value)}
                  required
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setApproveModalOpen(false)}
                  disabled={isApproving}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={isApproving}>
                  {isApproving ? 'Menyetujui...' : 'Setujui (Approve)'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Apply Modal */}
      {applyModalOpen && targetApplyCn && (
        <ModalPortal isOpen={applyModalOpen} onClose={() => setApplyModalOpen(false)}>
          <div className="card" style={{ maxWidth: '480px', width: '96vw', padding: '24px', boxShadow: 'var(--shadow-xl)' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>
              Potongkan ke Faktur Penjualan
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Gunakan saldo Credit Note <strong>#{targetApplyCn.creditNoteNumber}</strong> (Sisa Saldo:{' '}
              <strong style={{ color: 'var(--brand-ocean)' }}>{fmtCurrency(targetApplyCn.remainingAmount)}</strong>) untuk melunasi tagihan faktur pelanggan.
            </p>
            <form onSubmit={handleApplyCreditNote} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Pilih Faktur Belum Lunas *</label>
                {openInvoices.length === 0 ? (
                  <div className="alert alert-warning" style={{ fontSize: '12px', padding: '8px 12px' }}>
                    Tidak ditemukan faktur terbuka (outstanding) untuk pelanggan ini.
                  </div>
                ) : (
                  <select
                    className="form-control"
                    value={applyInvoiceId}
                    onChange={(e) => setApplyInvoiceId(e.target.value)}
                    required
                  >
                    {openInvoices.map((inv) => (
                      <option key={inv.value} value={inv.value}>
                        {inv.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Nominal yang Dipotongkan (Rp) *</label>
                <input
                  type="number"
                  min={1}
                  max={targetApplyCn.remainingAmount}
                  className="form-control"
                  style={{ fontWeight: 700 }}
                  value={applyAmount}
                  onChange={(e) => setApplyAmount(Math.min(targetApplyCn.remainingAmount, Number(e.target.value) || 0))}
                  required
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setApplyModalOpen(false)}
                  disabled={isApplying}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={isApplying || openInvoices.length === 0 || applyAmount <= 0}
                >
                  {isApplying ? 'Memproses...' : 'Terapkan Pemotongan'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
