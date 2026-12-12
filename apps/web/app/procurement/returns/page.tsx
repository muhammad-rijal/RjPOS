'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';

interface PurchaseReceiptOption {
  id: string;
  receiptNumber: string;
  receivedDate: string;
  supplierId: string;
  supplier?: { name: string };
  warehouse?: { name: string };
  purchaseOrder?: { id: string; poNumber: string };
}

interface ReturnableLine {
  id: string;
  poLineId?: string;
  productId: string;
  productName: string;
  variantId?: string | null;
  variantName?: string | null;
  sku: string;
  code?: string;
  lotId?: string;
  lotNumber?: string | null;
  expiryDate?: string | null;
  uomId?: string;
  uomName?: string;
  qtyReceived: number;
  alreadyReturnedQty: number;
  returnableQty: number;
  currentStockOnHand: number;
  unitCost: number;
  subtotal: number;
  isStockSufficient: boolean;
}

interface ReturnableReceiptInfo {
  receipt: {
    id: string;
    receiptNumber: string;
    receivedDate: string;
    status: string;
    notes?: string;
    supplier: { id: string; name: string; code: string };
    warehouse: { id: string; name: string; code: string };
    purchaseOrder?: { id: string; poNumber: string; orderDate: string };
  };
  isBilled: boolean;
  billingInfo?: {
    invoiceNumber: string;
    invoiceStatus: string;
    debtStatus: string;
    debtRemaining: number;
  } | null;
  lines: ReturnableLine[];
}

interface PurchaseReturnItem {
  id?: string;
  returnNumber: string;
  status?: string;
  receiptNumber?: string;
  poNumber?: string;
  purchaseOrderId?: string;
  supplier?: { id?: string; name: string; code?: string };
  warehouse?: { name: string; code: string };
  createdAt: string;
  actor?: { displayName?: string; email: string };
  notes?: string;
  totalAmount: number;
  lines: {
    id: string;
    product?: { name: string; sku: string };
    lot?: { lotNumber: string };
    quantity: number;
    unitCost: number;
    totalCost: number;
    notes?: string;
  }[];
}

function PurchaseReturnsContent() {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const { activeOutlet, selectedOutletIds } = useAuth();
  const searchParams = useSearchParams();
  const initialReceiptId = searchParams.get('receiptId') || '';

  const [returns, setReturns] = useState<PurchaseReturnItem[]>([]);
  const [receipts, setReceipts] = useState<PurchaseReceiptOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Table search & pagination
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [modalOpen, setModalOpen] = useState(false);
  const [detailModalItem, setDetailModalItem] = useState<PurchaseReturnItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Return Creation State
  const [selectedReceiptId, setSelectedReceiptId] = useState<string>(initialReceiptId);
  const [returnableInfo, setReturnableInfo] = useState<ReturnableReceiptInfo | null>(null);
  const [loadingReceiptInfo, setLoadingReceiptInfo] = useState(false);
  const [returnLines, setReturnLines] = useState<{
    lineId: string;
    productId: string;
    lotId?: string;
    qty: number;
    unitCost: number;
    reason: string;
  }[]>([]);
  const [generalNotes, setGeneralNotes] = useState('');

  const loadData = async () => {
    try {
      setLoading(true);
      const [retRes, rcRes] = await Promise.all([
        api.get<PurchaseReturnItem[]>('/procurement/returns'),
        api.get<PurchaseReceiptOption[]>('/procurement/purchase-receipts'),
      ]);

      setReturns(Array.isArray(retRes) ? retRes : (retRes as any)?.data || []);
      setReceipts(Array.isArray(rcRes) ? rcRes : (rcRes as any)?.data || []);
    } catch (err: any) {
      console.warn('Failed loading purchase return data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedOutletIds]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  useEffect(() => {
    const handleOutletChanged = () => {
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const loadReceiptReturnableInfo = async (receiptId: string) => {
    if (!receiptId) {
      setReturnableInfo(null);
      setReturnLines([]);
      return;
    }
    try {
      setLoadingReceiptInfo(true);
      const data = await api.get<ReturnableReceiptInfo>(`/procurement/purchase-receipts/${receiptId}/returnable`);
      setReturnableInfo(data);
      setReturnLines(
        data.lines.map((l) => ({
          lineId: l.id,
          productId: l.productId,
          lotId: l.lotId || undefined,
          qty: 0,
          unitCost: Number(l.unitCost) || 0,
          reason: '',
        })),
      );
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat rincian penerimaan barang (GRN)' : 'Failed to load goods receipt (GRN) details'), 'error');
      setReturnableInfo(null);
    } finally {
      setLoadingReceiptInfo(false);
    }
  };

  useEffect(() => {
    if (selectedReceiptId) {
      loadReceiptReturnableInfo(selectedReceiptId);
    }
  }, [selectedReceiptId]);

  const handleOpenModal = () => {
    setSelectedReceiptId(initialReceiptId);
    setReturnableInfo(null);
    setReturnLines([]);
    setGeneralNotes('');
    setModalOpen(true);
    if (initialReceiptId) {
      loadReceiptReturnableInfo(initialReceiptId);
    }
  };

  const updateReturnQty = (lineId: string, qty: number) => {
    setReturnLines((prev) =>
      prev.map((line) => (line.lineId === lineId ? { ...line, qty: Math.max(0, qty) } : line)),
    );
  };

  const updateReturnReason = (lineId: string, reason: string) => {
    setReturnLines((prev) =>
      prev.map((line) => (line.lineId === lineId ? { ...line, reason } : line)),
    );
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnableInfo) {
      showToast((locale === 'id' ? 'Silakan pilih Surat Penerimaan Barang (GRN) terlebih dahulu.' : 'Please select a Goods Receipt (GRN) first.'), 'error');
      return;
    }

    const activeLines = returnLines.filter((l) => l.qty > 0);
    if (activeLines.length === 0) {
      showToast((locale === 'id' ? 'Isi kuantitas retur minimal untuk satu barang.' : 'Enter a return quantity for at least one item.'), 'error');
      return;
    }

    for (const item of activeLines) {
      const lineInfo = returnableInfo.lines.find((l) => l.id === item.lineId);
      if (!lineInfo) continue;

      if (item.qty > lineInfo.returnableQty) {
        showToast(
          `Kuantitas retur untuk ${lineInfo.productName} (${item.qty}) melebihi sisa yang dapat diretur (${lineInfo.returnableQty}).`,
          'error',
        );
        return;
      }

      if (item.qty > lineInfo.currentStockOnHand) {
        showToast(
          `Stok fisik ${lineInfo.productName} di gudang tidak mencukupi (Tersedia: ${lineInfo.currentStockOnHand}, Diminta: ${item.qty}).`,
          'error',
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        purchaseReceiptId: returnableInfo.receipt.id,
        supplierId: returnableInfo.receipt.supplier.id,
        warehouseId: returnableInfo.receipt.warehouse.id,
        notes: generalNotes,
        lines: activeLines.map((l) => ({
          receiptLineId: l.lineId,
          productId: l.productId,
          lotId: l.lotId,
          qty: l.qty,
          unitCost: l.unitCost,
          reason: l.reason,
        })),
      };

      const res = await api.post<{ returnNumber: string; totalAmount: number; apAdjusted?: boolean; apAdjustmentNotes?: string }>(
        '/procurement/returns',
        payload,
      );

      const msg = res.apAdjustmentNotes
        ? `Retur ${res.returnNumber} berhasil dibuat! ${res.apAdjustmentNotes}`
        : `Retur ${res.returnNumber} berhasil dibuat dan stok gudang telah diperbarui.`;

      showToast(msg, 'success');
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memproses retur pembelian' : 'Failed to process purchase return'), 'error');
    } finally {
      setSubmitting(false);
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

  const filteredReturns = returns.filter((r) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      r.returnNumber.toLowerCase().includes(q) ||
      (r.poNumber && r.poNumber.toLowerCase().includes(q)) ||
      (r.receiptNumber && r.receiptNumber.toLowerCase().includes(q)) ||
      (r.supplier?.name && r.supplier.name.toLowerCase().includes(q)) ||
      (r.warehouse?.name && r.warehouse.name.toLowerCase().includes(q)) ||
      (r.notes && r.notes.toLowerCase().includes(q))
    );
  });

  const paginatedReturns = filteredReturns.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const totalCalculatedReturn = returnLines.reduce((acc, l) => acc + (Number(l.qty) || 0) * (Number(l.unitCost) || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <Link href="/procurement" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
              Pengadaan & Inventori
            </Link>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{locale === 'id' ? "Retur Pembelian" : "Purchase Returns"}</span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '6px' }}>{locale === 'id' ? "Retur Pembelian (Purchase Returns)" : "Purchase Returns"}</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
            {locale === 'id' ? "Pengembalian barang ke supplier berdasarkan No. Penerimaan (GRN) & PO, dengan validasi stok fisik dan penjagaan faktur hutang (AP)." : "Return goods to suppliers based on the Goods Receipt No. (GRN) & PO, with physical stock validation and payable (AP) invoice safeguards."}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" onClick={handleOpenModal} className="btn btn-primary">
            {locale === 'id' ? "+ Buat Retur Pembelian" : "+ New Purchase Return"}
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <div style={{ flex: '1 1 280px', maxWidth: '450px' }}>
            <input
              type="text"
              placeholder={locale === 'id' ? "Cari nomor retur, nomor PO, nomor GRN, supplier, gudang..." : "Search return number, PO number, GRN number, supplier, warehouse..."}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="form-control"
            />
          </div>
          <button type="button" onClick={loadData} className="btn btn-secondary btn-sm" title={locale === 'id' ? "Muat ulang" : "Reload"}>
            Refresh
          </button>
        </div>
      </div>

      {/* Table Card */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>{locale === 'id' ? 'No. Retur' : 'Return No.'}</th>
                <th>{locale === 'id' ? 'No. PO' : 'PO No.'}</th>
                <th>{locale === 'id' ? 'No. GRN' : 'GRN No.'}</th>
                <th>{locale === 'id' ? 'Supplier' : 'Supplier'}</th>
                <th>{locale === 'id' ? 'Gudang Pengirim' : 'Source Warehouse'}</th>
                <th>{locale === 'id' ? 'Tanggal Retur' : 'Return Date'}</th>
                <th>{locale === 'id' ? 'Item' : 'Items'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Nilai Retur' : 'Total Return Value'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Memuat data retur pembelian..." : "Loading purchase returns..."}
                  </td>
                </tr>
              ) : filteredReturns.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Belum ada data retur pembelian. Klik \"Buat Retur Pembelian\" untuk memulai." : "No purchase returns yet. Click \"New Purchase Return\" to start."}
                  </td>
                </tr>
              ) : (
                paginatedReturns.map((item) => (
                  <tr key={item.returnNumber}>
                    <td>
                      <strong style={{ color: 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
                        {item.returnNumber}
                      </strong>
                      {item.notes && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.notes}
                        </div>
                      )}
                    </td>
                    <td>
                      {item.poNumber ? (
                        item.purchaseOrderId ? (
                          <Link
                            href={`/procurement/orders/${item.purchaseOrderId}`}
                            style={{ color: 'var(--brand-ocean)', fontWeight: 700, fontFamily: 'var(--font-mono)' }}
                          >
                            {item.poNumber}
                          </Link>
                        ) : (
                          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{item.poNumber}</span>
                        )
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>-</span>
                      )}
                    </td>
                    <td>
                      <span style={{ fontFamily: 'var(--font-mono)' }}>{item.receiptNumber || '-'}</span>
                    </td>
                    <td>
                      <strong>{item.supplier?.name || '-'}</strong>
                    </td>
                    <td>
                      <span className="badge badge-neutral">{item.warehouse?.name || 'Gudang'}</span>
                    </td>
                    <td>{fmtDate(item.createdAt)}</td>
                    <td>
                      <span className="badge badge-neutral">{item.lines?.length || 0} item</span>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--color-danger)' }}>
                      {fmtCurrency(item.totalAmount)}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <ActionMenu
                        size="sm"
                        align="right"
                        actions={[
                          {
                            label: (locale === 'id' ? 'Detail Retur' : 'Return Details'),
                            onClick: () => setDetailModalItem(item),
                            icon: (
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                <circle cx="12" cy="12" r="3" />
                              </svg>
                            ),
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

        {/* Reusable Standardized Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredReturns.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel={locale === 'id' ? 'retur pembelian' : 'purchase returns'}
        />
      </div>

      {/* Detail Return Document Modal */}
      {detailModalItem && (
        <ModalPortal isOpen={!!detailModalItem} onClose={() => setDetailModalItem(null)}>
          <div className="card" style={{ maxWidth: '680px', width: '96vw', padding: '24px', boxShadow: 'var(--shadow-xl)' }}>
            <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <h3 style={{ fontSize: '18px', fontWeight: 700 }}>{locale === 'id' ? "Dokumen Retur Pembelian" : "Purchase Return Document"}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDetailModalItem(null)}
              >
                ✕
              </button>
            </div>

            <div className="printable-a4" style={{ background: '#ffffff', color: '#000000', padding: '16px', borderRadius: '8px' }}>
              <div style={{ textAlign: 'center', borderBottom: '2px solid #000', paddingBottom: '8px', marginBottom: '14px' }}>
                <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, textTransform: 'uppercase' }}>
                  {locale === 'id' ? 'NOTA RETUR PEMBELIAN' : 'PURCHASE DEBIT MEMO'}
                </h2>
                <div style={{ fontSize: '12px', fontWeight: 700 }}>#{detailModalItem.returnNumber}</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', marginBottom: '14px' }}>
                <div>
                  <div><strong>Supplier:</strong> {detailModalItem.supplier?.name || '-'}</div>
                  <div><strong>No. PO:</strong> #{detailModalItem.poNumber || '-'}</div>
                  <div><strong>No. GRN:</strong> #{detailModalItem.receiptNumber || '-'}</div>
                </div>
                <div>
                  <div><strong>{locale === 'id' ? "Gudang Asal:" : "Origin Warehouse:"}</strong> {detailModalItem.warehouse?.name || '-'}</div>
                  <div><strong>{locale === 'id' ? "Tanggal Retur:" : "Return Date:"}</strong> {fmtDate(detailModalItem.createdAt)}</div>
                  <div><strong>Status:</strong> {detailModalItem.status}</div>
                </div>
              </div>

              <div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', marginBottom: '14px' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-card-subtle)', borderTop: '1px solid #000', borderBottom: '1px solid #000' }}>
                      <th style={{ padding: '6px 8px', textAlign: 'center', width: '30px' }}>#</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left' }}>{locale === 'id' ? 'Produk' : 'Product'}</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left', width: '110px' }}>SKU</th>
                      <th style={{ padding: '6px 8px', textAlign: 'center', width: '80px' }}>{locale === 'id' ? 'Qty' : 'Qty'}</th>
                      <th style={{ padding: '6px 8px', textAlign: 'right', width: '110px' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                      <th style={{ padding: '6px 8px', textAlign: 'right', width: '120px' }}>{locale === 'id' ? 'Total Nilai' : 'Total Value'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailModalItem.lines.map((l, i) => (
                      <tr key={l.id || i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '6px 8px', textAlign: 'center' }}>{i + 1}</td>
                        <td style={{ padding: '6px 8px' }}><strong>{l.product?.name || '-'}</strong></td>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontSize: '10px' }}>{l.product?.sku || '-'}</td>
                        <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 700, color: 'var(--color-danger-text)' }}>
                          {Number(l.quantity).toLocaleString()}
                        </td>
                        <td style={{ padding: '6px 8px', textAlign: 'right' }}>{fmtCurrency(l.unitCost)}</td>
                        <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, color: 'var(--color-danger-text)' }}>
                          {fmtCurrency(l.totalCost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ borderTop: '2px solid #000', fontWeight: 700 }}>
                      <td colSpan={5} style={{ padding: '8px', textAlign: 'right' }}>{locale === 'id' ? "Total Nilai Retur:" : "Total Return Value:"}</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontSize: '13px', color: 'var(--color-danger-text)' }}>
                        {fmtCurrency(detailModalItem.totalAmount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {detailModalItem.notes && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                  <strong>{locale === 'id' ? "Catatan / Alasan Retur:" : "Return Notes / Reason:"}</strong> {detailModalItem.notes}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', textAlign: 'center', marginTop: '24px', fontSize: '11px' }}>
                <div>
                  <div>{locale === 'id' ? "Petugas Gudang Pengirim," : "Sending Warehouse Staff,"}</div>
                  <div style={{ height: '45px' }} />
                  <div style={{ borderTop: '1px solid #000', margin: '0 10px', fontWeight: 700 }}>{locale === 'id' ? "( Bagian Gudang )" : "( Warehouse )"}</div>
                </div>
                <div>
                  <div>Kurir / Ekspedisi,</div>
                  <div style={{ height: '45px' }} />
                  <div style={{ borderTop: '1px solid #000', margin: '0 10px', fontWeight: 700 }}>( Driver / Pengantar )</div>
                </div>
                <div>
                  <div>{locale === 'id' ? "Diterima Supplier," : "Received by Supplier,"}</div>
                  <div style={{ height: '45px' }} />
                  <div style={{ borderTop: '1px solid #000', margin: '0 10px', fontWeight: 700 }}>( {detailModalItem.supplier?.name || 'Supplier'} )</div>
                </div>
              </div>
            </div>

            <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => window.print()}
              >
                {locale === 'id' ? "Cetak Dokumen" : "Print Document"}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setDetailModalItem(null)}
              >
                {locale === 'id' ? "Tutup" : "Close"}
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Create Return Modal */}
      {modalOpen && (
        <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
          <div className="card" style={{ maxWidth: '850px', width: '96vw', padding: '24px', boxShadow: 'var(--shadow-xl)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
              <h3 style={{ fontSize: '18px', fontWeight: 700 }}>{locale === 'id' ? "Buat Retur Pembelian ke Supplier" : "Create Purchase Return to Supplier"}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setModalOpen(false)}
                disabled={submitting}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitReturn} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Step 1: Select GRN */}
              <div style={{ padding: '14px', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                  <label className="form-label" style={{ margin: 0 }}>
                    {locale === 'id' ? "1. Pilih Nomor Surat Penerimaan Barang (GRN) *" : "1. Select Goods Receipt Number (GRN) *"}
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 10px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', fontSize: '12px' }}>
                    <span>{locale === 'id' ? "Outlet Aktif:" : "Active Outlet:"} <strong>{activeOutlet?.name || '-'}</strong></span>
                    <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>{locale === 'id' ? "Otomatis" : "Automatic"}</span>
                  </div>
                </div>
                <SearchableSelect
                  placeholder={locale === 'id' ? "-- Cari / Pilih Nomor GRN, Supplier, atau No. PO --" : "-- Search / Select GRN Number, Supplier, or PO No. --"}
                  value={selectedReceiptId}
                  onChange={(val) => setSelectedReceiptId(val)}
                  options={receipts
                    .filter((r: any) => {
                      if (!activeOutlet?.id || activeOutlet.id === 'ALL') return true;
                      const grnOutId = r.warehouse?.outletId || r.purchaseOrder?.outletId;
                      return !grnOutId || grnOutId === activeOutlet.id;
                    })
                    .map((r) => ({
                      value: r.id,
                      label: `${r.receiptNumber} - ${r.supplier?.name || 'Supplier'} (${r.warehouse?.name || 'Gudang'}) ${r.purchaseOrder ? `[PO: ${r.purchaseOrder.poNumber}]` : ''}`,
                    }))}
                />
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                  {locale === 'id' ? "Retur wajib merujuk pada bukti penerimaan fisik barang (GRN) untuk memastikan validitas kuantitas dan harga perolehan." : "Returns must refer to a physical goods receipt (GRN) to validate quantity and acquisition cost."}
                </span>
              </div>

              {loadingReceiptInfo && (
                <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? "Memuat rincian barang dari GRN..." : "Loading goods details from GRN..."}
                </div>
              )}

              {/* Step 2: GRN & AP Status Header */}
              {returnableInfo && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                    <div style={{ padding: '12px', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Supplier</div>
                      <strong>{returnableInfo.receipt.supplier.name}</strong>
                    </div>
                    <div style={{ padding: '12px', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Gudang Penyimpanan" : "Storage Warehouse"}</div>
                      <strong>{returnableInfo.receipt.warehouse.name}</strong>
                    </div>
                    <div style={{ padding: '12px', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Purchase Order</div>
                      <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                        {returnableInfo.receipt.purchaseOrder?.poNumber || 'Tanpa PO'}
                      </strong>
                    </div>
                  </div>

                  {/* AP Billing Guard Alert */}
                  {returnableInfo.isBilled ? (
                    <div className="alert alert-warning" style={{ fontSize: '12px' }}>
                      <strong>{locale === 'id' ? "Perhatian Penjagaan Faktur & Hutang (AP):" : "Invoice & Payable (AP) Safeguard Notice:"}</strong> GRN ini sudah terbit Faktur Pembelian (No. Faktur: {returnableInfo.billingInfo?.invoiceNumber}). Retur ini akan otomatis memotong sisa hutang dagang pada faktur tersebut (Sisa Hutang: {fmtCurrency(returnableInfo.billingInfo?.debtRemaining || 0)}).
                    </div>
                  ) : (
                    <div className="alert alert-info" style={{ fontSize: '12px' }}>
                      {locale === 'id' ? "GRN ini belum difakturkan. Pengembalian barang akan langsung memotong sisa barang yang dapat difakturkan di masa mendatang." : "This GRN has not been invoiced. Returning goods will immediately reduce the quantity that can be invoiced later."}
                    </div>
                  )}

                  {/* Step 3: Return Lines Table */}
                  <div>
                    <label className="form-label" style={{ marginBottom: '8px' }}>
                      {locale === 'id' ? "2. Rincian Barang yang Diretur (Isi kuantitas retur)" : "2. Returned Items (Enter return quantity)"}
                    </label>

                    <table className="data-table" style={{ width: '100%' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'Produk / SKU' : 'Product / SKU'}</th>
                          <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Diterima' : 'Received'}</th>
                          <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Sisa Retur' : 'Returnable'}</th>
                          <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Stok Fisik' : 'On-Hand Stock'}</th>
                          <th style={{ width: '120px', textAlign: 'center' }}>{locale === 'id' ? 'Qty Retur *' : 'Return Qty *'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Harga Beli' : 'Purchase Price'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal' : 'Subtotal'}</th>
                          <th>{locale === 'id' ? 'Alasan Retur' : 'Return Reason'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {returnableInfo.lines.map((line) => {
                          const currentLine = returnLines.find((l) => l.lineId === line.id);
                          const returnQty = currentLine?.qty || 0;
                          const unitCost = Number(line.unitCost) || 0;
                          const lineSubtotal = returnQty * unitCost;
                          const maxAllowed = Math.min(line.returnableQty, line.currentStockOnHand);
                          const isOverLimit = returnQty > maxAllowed;

                          return (
                            <tr key={line.id}>
                              <td>
                                <strong>{line.productName}</strong>
                                {line.variantName && (
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                    {locale === 'id' ? 'Varian' : 'Variant'}: {line.variantName}
                                  </div>
                                )}
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                  SKU: {line.sku} {line.lotNumber ? `| Lot: ${line.lotNumber}` : ''}
                                </div>
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                {line.qtyReceived} <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{line.uomName || ''}</span>
                              </td>
                              <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                {line.returnableQty} <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{line.uomName || ''}</span>
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                <span className={`badge ${line.currentStockOnHand >= line.returnableQty ? 'badge-success' : 'badge-warning'}`}>
                                  {line.currentStockOnHand} {line.uomName || ''}
                                </span>
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min={0}
                                  max={maxAllowed}
                                  step="any"
                                  value={returnQty || ''}
                                  placeholder="0"
                                  disabled={maxAllowed <= 0}
                                  onChange={(e) => updateReturnQty(line.id, parseFloat(e.target.value) || 0)}
                                  className={`form-control form-control-sm ${isOverLimit ? 'is-invalid' : ''}`}
                                  style={{ textAlign: 'center', fontWeight: 700 }}
                                />
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(unitCost)}</td>
                              <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--color-danger)' }}>
                                {fmtCurrency(lineSubtotal)}
                              </td>
                              <td>
                                <input
                                  type="text"
                                  placeholder="Alasan retur..."
                                  value={currentLine?.reason || ''}
                                  onChange={(e) => updateReturnReason(line.id, e.target.value)}
                                  className="form-control form-control-sm"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Step 4: Notes and Summary */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px', alignItems: 'end' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">{locale === 'id' ? "Catatan Tambahan Retur" : "Additional Return Notes"}</label>
                      <textarea
                        rows={2}
                        className="form-control"
                        placeholder={locale === 'id' ? "Catatan untuk surat jalan retur / tanda terima pengembalian supplier..." : "Notes for the return delivery note / supplier return receipt..."}
                        value={generalNotes}
                        onChange={(e) => setGeneralNotes(e.target.value)}
                      />
                    </div>

                    <div style={{ padding: '14px', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)', textAlign: 'right' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Total Nilai Retur" : "Total Return Value"}</div>
                      <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
                        {fmtCurrency(totalCalculatedReturn)}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {returnLines.filter((l) => l.qty > 0).length} item dipilih
                      </div>
                    </div>
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setModalOpen(false)}
                  disabled={submitting}
                >
                  {locale === 'id' ? "Batal" : "Cancel"}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={submitting || !returnableInfo || totalCalculatedReturn <= 0}
                >
                  {submitting ? (locale === 'id' ? "Memproses Retur..." : "Processing return...") : (locale === 'id' ? "Konfirmasi Retur & Potong Stok" : "Confirm Return & Deduct Stock")}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}

export default function PurchaseReturnsPage() {
  return (
    <Suspense fallback={<div style={{ padding: '24px' }}><span className="spinner spinner-sm" /></div>}>
      <PurchaseReturnsContent />
    </Suspense>
  );
}
