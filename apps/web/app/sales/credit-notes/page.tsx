'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { ModalPortal } from '@/components/common/Modal';

interface CreditNoteItem {
  id: string;
  creditNoteNumber: string;
  creditDate: string;
  totalAmount: number;
  status: string;
  reason: string;
  salesInvoiceId?: string | null;
  customer?: { id: string; name: string; code?: string };
  outlet?: { id: string; name: string };
  salesInvoice?: {
    id: string;
    invoiceNumber: string;
    termsOfPayment?: string;
    salesOrder?: { id: string; orderNumber: string; posSessionId?: string | null };
  };
  lines?: any[];
}

function CreditNotesContent() {
  const { locale, t } = useI18n();
  const { selectedOutletIds } = useAuth();
  const [creditNotes, setCreditNotes] = useState<CreditNoteItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'POS' | 'TOP'>('ALL');

  // Detail Modal
  const [selectedCN, setSelectedCN] = useState<CreditNoteItem | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadCreditNotes = async () => {
    try {
      setLoading(true);
      const res = await api.get<CreditNoteItem[]>('/finance/credit-notes');
      setCreditNotes(Array.isArray(res) ? res : (res as any)?.data || []);
    } catch (err: any) {
      console.warn('Failed loading credit notes:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCreditNotes();
  }, [selectedOutletIds]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, sourceFilter]);

  useEffect(() => {
    const handleOutletChanged = () => {
      loadCreditNotes();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const fmtCurrency = (v: number) => `Rp ${Number(v || 0).toLocaleString(currencyLocale)}`;
  const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'medium' }) : '-';

  // Classification for POS vs TOP
  const checkIsTop = (cn: CreditNoteItem) => {
    const top = cn.salesInvoice?.termsOfPayment;
    return !!(top && top !== 'CASH');
  };

  // Calculations
  const totalRefundAmount = creditNotes.reduce((sum, c) => sum + Number(c.totalAmount || 0), 0);
  const posRefundAmount = creditNotes
    .filter((c) => !checkIsTop(c))
    .reduce((sum, c) => sum + Number(c.totalAmount || 0), 0);
  const topRefundAmount = creditNotes
    .filter((c) => checkIsTop(c))
    .reduce((sum, c) => sum + Number(c.totalAmount || 0), 0);

  // Filtering
  const filteredNotes = creditNotes.filter((c) => {
    const isTopDoc = checkIsTop(c);

    // Source filter
    if (sourceFilter === 'POS' && isTopDoc) return false;
    if (sourceFilter === 'TOP' && !isTopDoc) return false;

    // Search query
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      c.creditNoteNumber.toLowerCase().includes(q) ||
      c.customer?.name?.toLowerCase().includes(q) ||
      c.reason?.toLowerCase().includes(q) ||
      c.salesInvoice?.invoiceNumber?.toLowerCase().includes(q)
    );
  });

  const paginatedNotes = filteredNotes.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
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
            {t('sales.creditNotesSubtitle')}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px' }}>
          <Link href="/sales/orders" className="btn btn-secondary">
            🛒 {t('sales.tabOrders')}
          </Link>
          <Link href="/sales/payments" className="btn btn-primary">
            💳 {t('sales.recordPayment')}
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {locale === 'id' ? 'Total Akumulasi Uang Keluar (Refund)' : 'Total Refund / Returns'}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--color-danger)' }}>{fmtCurrency(totalRefundAmount)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{locale === 'id' ? 'Total nilai pengembalian retur' : 'Total value of refunded returns'}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {locale === 'id' ? 'Retur Penjualan Kasir POS / Ritel' : 'POS Cashier / Retail Returns'}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--color-warning)' }}>{fmtCurrency(posRefundAmount)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{locale === 'id' ? 'Retur transaksi kasir ritel' : 'Retail cashier returns'}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {locale === 'id' ? 'Retur Faktur Tagihan TOP' : 'TOP Invoice Credit Returns'}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--brand-ocean)' }}>{fmtCurrency(topRefundAmount)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{locale === 'id' ? 'Retur faktur tempo kredit mitra' : 'B2B credit invoice returns'}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {locale === 'id' ? 'Total Dokumen Nota Kredit' : 'Total Credit Notes'}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--text-main)' }}>{creditNotes.length} {locale === 'id' ? 'Dokumen' : 'Documents'}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{locale === 'id' ? 'Nota retur resmi diterbitkan' : 'Officially issued return notes'}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="form-control"
            placeholder={locale === 'id' ? 'Cari no. credit note, pelanggan, alasan, order...' : 'Search credit note no, customer, reason, order...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: '350px' }}
          />

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>{t('sales.sourceType')}:</span>
            {[
              { id: 'ALL', label: locale === 'id' ? 'Semua Sumber' : 'All Sources' },
              { id: 'POS', label: locale === 'id' ? '🛒 Kasir POS / Ritel' : '🛒 POS / Retail' },
              { id: 'TOP', label: locale === 'id' ? '📄 Faktur TOP' : '📄 TOP Invoices' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                className={`btn btn-sm ${sourceFilter === s.id ? 'btn-primary' : 'btn-ghost'}`}
                style={{ border: sourceFilter === s.id ? 'none' : '1px solid var(--border-color)' }}
                onClick={() => setSourceFilter(s.id as any)}
              >
                {s.label}
              </button>
            ))}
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
                <th>{t('sales.customer')}</th>
                <th>{locale === 'id' ? 'Rujukan Order / Faktur' : 'Reference Order / Invoice'}</th>
                <th>{locale === 'id' ? 'Alasan Retur' : 'Return Reason'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nominal Refund (Uang Keluar)' : 'Refund Amount'}</th>
                <th style={{ textAlign: 'center' }}>{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    {t('common.loading')}
                  </td>
                </tr>
              ) : filteredNotes.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    {t('sales.noCreditNotes')}
                  </td>
                </tr>
              ) : (
                paginatedNotes.map((cn) => {
                  const isTopDoc = checkIsTop(cn);

                  return (
                    <tr key={cn.id}>
                      <td>
                        <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-danger)' }}>
                          {cn.creditNoteNumber}
                        </strong>
                      </td>
                      <td>{fmtDate(cn.creditDate)}</td>
                      <td>
                        <strong>{cn.customer?.name || 'Pelanggan Umum'}</strong>
                      </td>
                      <td>
                        {isTopDoc ? (
                          <div>
                            <span className="badge badge-info" style={{ fontSize: '11px' }}>
                              📄 Faktur TOP ({cn.salesInvoice?.termsOfPayment})
                            </span>
                            {cn.salesInvoice?.invoiceNumber && (
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: '2px' }}>
                                #{cn.salesInvoice.invoiceNumber}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div>
                            <span className="badge badge-warning" style={{ fontSize: '11px' }}>
                              🛒 Kasir POS / Ritel
                            </span>
                            {cn.salesInvoice?.salesOrder?.orderNumber && (
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: '2px' }}>
                                #{cn.salesInvoice.salesOrder.orderNumber}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td>{cn.reason || '-'}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--color-danger)' }}>
                        {fmtCurrency(cn.totalAmount)}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <ActionMenu
                          items={[
                            {
                              label: 'Detail Nota Kredit',
                              icon: '🔍',
                              onClick: () => {
                                setSelectedCN(cn);
                                setDetailModalOpen(true);
                              },
                            },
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

        <Pagination
          currentPage={currentPage}
          totalItems={filteredNotes.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="nota kredit"
        />
      </div>

      {/* Credit Note Detail Modal */}
      <ModalPortal isOpen={detailModalOpen && !!selectedCN} onClose={() => setDetailModalOpen(false)}>
        {selectedCN && (
          <div className="card" style={{ maxWidth: '650px', width: '96vw', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)', margin: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--color-danger)' }}>
                  📄 Detail Nota Kredit Penjualan
                </h2>
                <span className="badge badge-warning" style={{ fontFamily: 'var(--font-mono)' }}>
                  {selectedCN.creditNoteNumber}
                </span>
              </div>
              <button className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>✕</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '12px',
                padding: '14px',
                backgroundColor: 'var(--bg-secondary)',
                borderRadius: '6px'
              }}>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Pelanggan</div>
                  <strong>{selectedCN.customer?.name || 'Pelanggan Umum'}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Waktu Terbit Retur</div>
                  <strong>{fmtDate(selectedCN.creditDate)}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Rujukan Transaksi</div>
                  <strong>
                    {checkIsTop(selectedCN)
                      ? `📄 Retur Faktur TOP (${selectedCN.salesInvoice?.invoiceNumber})`
                      : '🛒 Retur Kasir POS / Ritel'}
                  </strong>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Alasan Penerbitan Retur</div>
                  <strong style={{ color: 'var(--text-main)' }}>{selectedCN.reason || 'Restok / Retur Penjualan'}</strong>
                </div>
              </div>

              {/* Total Refund Summary */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: 'var(--bg-secondary)',
                padding: '16px',
                borderRadius: '6px',
                borderLeft: '4px solid var(--color-danger)'
              }}>
                <div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Total Nominal Refund (Uang Keluar)</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Nilai pengembalian dana retur penjualan</div>
                </div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-danger)' }}>
                  {fmtCurrency(selectedCN.totalAmount)}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}

export default function CreditNotesPage() {
  return (
    <Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-muted)' }}>Memuat Nota Kredit Penjualan...</div>}>
      <CreditNotesContent />
    </Suspense>
  );
}
