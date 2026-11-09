'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';

interface PoLine {
  id: string;
  productId: string;
  variantId?: string | null;
  variant?: { id: string; sku: string; variantName?: string } | null;
  product?: {
    id: string;
    name: string;
    sku: string;
    code: string;
    baseUomId?: string;
    baseUom?: { id: string; name: string; code: string };
    uomConversions?: Array<{
      id?: string;
      fromUomId: string;
      toUomId?: string;
      conversionRatio: number;
    }>;
  };
  uomId?: string;
  uom?: { id: string; name: string; code: string };
  qtyOrdered: number;
  qtyReceived: number;
  qtyReturned?: number;
  qtyNetReceived?: number;
  unitPrice: number;
  taxRate: number;
  subtotal: number;
  receiptLines?: { qtyReceived: number }[];
}

interface PoReceipt {
  id: string;
  receiptNumber?: string;
  receivedDate: string;
  warehouse?: { name: string; code: string };
  lines: { product?: { name: string }; qtyReceived: number; lot?: { lotNumber: string } }[];
}

interface PoReturn {
  id: string;
  returnNumber: string;
  date: string;
  warehouseName: string;
  productName: string;
  quantity: number;
  notes: string;
}

interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: string;
  orderDate: string;
  expectedDeliveryDate?: string;
  notes?: string;
  totalAmount: number;
  supplier?: { id: string; name: string; code: string };
  createdBy?: { displayName?: string; email: string };
  approvedBy?: { displayName?: string; email: string } | null;
  lines: PoLine[];
  receipts: PoReceipt[];
  returns?: PoReturn[];
}

export default function PurchaseOrderDetailPage() {
  const { t, locale } = useI18n();
  const params = useParams();
  const poId = params?.id as string;

  const STATUS_MAP: Record<string, { label: string; badge: string }> = {
    DRAFT: { label: locale === 'id' ? 'Draft' : 'Draft', badge: 'badge-neutral' },
    SUBMITTED: { label: locale === 'id' ? 'Dikonfirmasi' : 'Confirmed', badge: 'badge-primary' },
    PARTIALLY_RECEIVED: { label: locale === 'id' ? 'Sebagian Diterima' : 'Partially Received', badge: 'badge-warning' },
    RECEIVED: { label: locale === 'id' ? 'Diterima Penuh' : 'Fully Received', badge: 'badge-success' },
    CLOSED: { label: locale === 'id' ? 'Ditutup' : 'Closed', badge: 'badge-neutral' },
    CANCELLED: { label: locale === 'id' ? 'Dibatalkan' : 'Cancelled', badge: 'badge-danger' },
  };

  const [po, setPo] = useState<PurchaseOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'items' | 'receipts' | 'returns'>('items');
  const [linesPage, setLinesPage] = useState(1);
  const [linesPageSize, setLinesPageSize] = useState(10);

  // Close PO Modal
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closeNotes, setCloseNotes] = useState('');
  const [closingPo, setClosingPo] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadPO = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.get<PurchaseOrder>(`/procurement/purchase-orders/${poId}`);
      setPo(res);
    } catch (err: any) {
      setError(err.message || (locale === 'id' ? 'Gagal memuat detail Purchase Order' : 'Failed to load Purchase Order details'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (poId) loadPO();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poId]);

  const [confirmModalState, setConfirmModalState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    variant: 'primary' | 'danger' | 'warning' | 'success';
    confirmLabel?: string;
    onConfirm: () => Promise<void> | void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    variant: 'primary',
    onConfirm: () => {},
  });

  const handleAction = (action: 'confirm' | 'approve' | 'cancel') => {
    if (!po) return;
    const config = {
      confirm: {
        title: locale === 'id' ? 'Konfirmasi Purchase Order' : 'Confirm Purchase Order',
        message: locale === 'id' ? 'Konfirmasi PO ini? Status akan berubah menjadi Dikonfirmasi.' : 'Confirm this PO? Status will change to Confirmed.',
        variant: 'primary' as const,
        confirmLabel: locale === 'id' ? 'Konfirmasi PO' : 'Confirm PO',
      },
      approve: {
        title: locale === 'id' ? 'Setujui Purchase Order' : 'Approve Purchase Order',
        message: locale === 'id' ? 'Setujui PO ini? Anda menyatakan PO ini siap untuk proses penerimaan barang (GRN).' : 'Approve this PO? Ready for goods receipt (GRN).',
        variant: 'success' as const,
        confirmLabel: locale === 'id' ? 'Setujui PO' : 'Approve PO',
      },
      cancel: {
        title: locale === 'id' ? 'Batalkan Purchase Order' : 'Cancel Purchase Order',
        message: locale === 'id' ? 'Batalkan PO ini? Tindakan ini tidak dapat dikembalikan.' : 'Cancel this PO? This action cannot be undone.',
        variant: 'danger' as const,
        confirmLabel: locale === 'id' ? 'Batalkan PO' : 'Cancel PO',
      },
    }[action];

    setConfirmModalState({
      isOpen: true,
      title: config.title,
      message: config.message,
      variant: config.variant,
      confirmLabel: config.confirmLabel,
      onConfirm: async () => {
        setActionLoading(true);
        try {
          await api.post(`/procurement/purchase-orders/${poId}/${action}`, {});
          const labels: Record<string, string> = {
            confirm: locale === 'id' ? 'dikonfirmasi' : 'confirmed',
            approve: locale === 'id' ? 'disetujui' : 'approved',
            cancel: locale === 'id' ? 'dibatalkan' : 'cancelled',
          };
          showNotification('success', locale === 'id' ? `PO berhasil ${labels[action]}` : `PO ${labels[action]} successfully`);
          await loadPO();
        } catch (err: any) {
          showNotification('error', err.message || (locale === 'id' ? 'Gagal melakukan aksi' : 'Failed to execute action'));
        } finally {
          setActionLoading(false);
          setConfirmModalState((prev) => ({ ...prev, isOpen: false }));
        }
      },
    });
  };

  const handleClosePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!po) return;
    setClosingPo(true);
    try {
      await api.post(`/procurement/purchase-orders/${poId}/close`, { notes: closeNotes });
      showNotification('success', locale === 'id' ? 'Purchase Order berhasil ditutup (Closed).' : 'Purchase Order closed successfully.');
      setCloseModalOpen(false);
      setCloseNotes('');
      await loadPO();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menutup Purchase Order' : 'Failed to close Purchase Order'));
    } finally {
      setClosingPo(false);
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

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)', fontSize: '14px' }}>
        {locale === 'id' ? 'Memuat data Purchase Order...' : 'Loading Purchase Order details...'}
      </div>
    );
  }

  if (error || !po) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '24px' }}>
        <div className="alert alert-danger">{error || (locale === 'id' ? 'Purchase Order tidak ditemukan.' : 'Purchase Order not found.')}</div>
        <div>
          <Link href="/procurement/orders" className="btn btn-secondary btn-sm">
            {locale === 'id' ? '← Kembali ke Daftar PO' : '← Back to PO List'}
          </Link>
        </div>
      </div>
    );
  }

  const statusInfo = STATUS_MAP[po.status] ?? { label: po.status, badge: 'badge-neutral' };
  const isDraft = po.status === 'DRAFT';
  const canReceive = ['SUBMITTED', 'PARTIALLY_RECEIVED'].includes(po.status);
  const canBill = ['SUBMITTED', 'PARTIALLY_RECEIVED', 'RECEIVED'].includes(po.status);
  const canReturn = Boolean(po.receipts && po.receipts.length > 0);
  const canClose = !['DRAFT', 'CLOSED', 'CANCELLED'].includes(po.status);
  const canCancel = isDraft || (!['RECEIVED', 'CLOSED', 'CANCELLED'].includes(po.status));

  const totalOrdered = po.lines.reduce((s, l) => s + Number(l.qtyOrdered || 0), 0);
  const totalReceived = po.lines.reduce((s, l) => {
    const rcv = l.receiptLines?.reduce((x, r) => x + r.qtyReceived, 0) ?? l.qtyReceived ?? 0;
    return s + Number(rcv || 0);
  }, 0);
  const totalReturned = po.lines.reduce((s, l) => s + Number(l.qtyReturned || 0), 0);
  const totalNetReceived = Math.max(0, totalReceived - totalReturned);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Toast Notification */}
      {notification && (
        <div
          className={`alert ${notification.type === 'success' ? 'alert-success' : 'alert-danger'}`}
          style={{
            position: 'fixed',
            top: '16px',
            right: '16px',
            zIndex: 1000001,
            minWidth: '280px',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          {notification.message}
        </div>
      )}

      {/* Header */}
      <div
        className="card"
        style={{
          padding: '20px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              color: 'var(--text-muted)',
              marginBottom: '6px',
            }}
          >
            <Link href="/procurement/orders" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
              Purchase Orders
            </Link>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)', fontFamily: 'var(--font-mono)' }}>
              {po.poNumber}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <h1 style={{ fontSize: '24px', margin: 0, fontFamily: 'var(--font-mono)' }}>{po.poNumber}</h1>
            <span className={`badge ${statusInfo.badge}`}>{statusInfo.label}</span>
          </div>

          <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {locale === 'id' ? 'Supplier: ' : 'Supplier: '}
            <strong style={{ color: 'var(--text-main)' }}>{po.supplier?.name}</strong>{' '}
            <span style={{ fontFamily: 'var(--font-mono)' }}>({po.supplier?.code})</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          {isDraft ? (
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={actionLoading}
                onClick={() => handleAction('approve')}
              >
                {locale === 'id' ? '✅ Setujui PO (Approve)' : '✅ Approve PO'}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={actionLoading}
                onClick={() => handleAction('cancel')}
              >
                {locale === 'id' ? '❌ Tolak PO (Reject)' : '❌ Reject PO'}
              </button>
            </>
          ) : (
            <>
              {canReceive && (
                <Link href={`/procurement/receipts?poId=${po.id}`} className="btn btn-primary btn-sm">
                  {locale === 'id' ? '🚚 Terima Barang (GRN)' : '🚚 Receive Goods (GRN)'}
                </Link>
              )}
              {canBill && (
                <Link
                  href={`/procurement/bills?poId=${po.id}&supplierId=${po.supplier?.id}`}
                  className="btn btn-secondary btn-sm"
                >
                  {locale === 'id' ? '📄 Buat Bill (AP)' : '📄 Create Bill (AP)'}
                </Link>
              )}
              {canReturn && (
                <Link
                  href={
                    po.receipts && po.receipts.length > 0 && po.receipts[0]
                      ? `/procurement/returns?receiptId=${po.receipts[0].id}`
                      : `/procurement/returns`
                  }
                  className="btn btn-secondary btn-sm"
                >
                  {locale === 'id' ? '🔄 Retur Barang (GRN)' : '🔄 Return Goods (GRN)'}
                </Link>
              )}
              {canClose && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setCloseModalOpen(true)}
                >
                  {locale === 'id' ? 'Tutup PO' : 'Close PO'}
                </button>
              )}
              {canCancel && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={actionLoading}
                  onClick={() => handleAction('cancel')}
                >
                  {locale === 'id' ? 'Batalkan' : 'Cancel'}
                </button>
              )}
            </>
          )}
          <Link href="/procurement/orders" className="btn btn-secondary btn-sm">
            {locale === 'id' ? '← Kembali' : '← Back'}
          </Link>
        </div>
      </div>

      {/* DRAFT Alert Banner */}
      {isDraft && (
        <div
          style={{
            padding: '14px 18px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--brand-ocean)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '20px' }}>🔒</span>
            <div>
              <strong style={{ color: 'var(--text-main)', fontSize: '14px', display: 'block' }}>
                {locale === 'id' ? 'Purchase Order Berstatus DRAFT (Belum Disetujui)' : 'Purchase Order is in DRAFT Status (Pending Approval)'}
              </strong>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id'
                  ? 'Tindakan penerimaan barang (GRN), pembuatan tagihan vendor (Bill), dan retur terkunci hingga Purchase Order ini disetujui.'
                  : 'Goods receipt (GRN), vendor billing (Bill), and returns are locked until this Purchase Order is approved.'}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={actionLoading}
              onClick={() => handleAction('approve')}
            >
              {locale === 'id' ? '✅ Setujui PO' : '✅ Approve PO'}
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={actionLoading}
              onClick={() => handleAction('cancel')}
            >
              {locale === 'id' ? '❌ Tolak PO' : '❌ Reject PO'}
            </button>
          </div>
        </div>
      )}

      {/* Info Metric Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '12px',
        }}
      >
        <div className="card" style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>
            {locale === 'id' ? 'Tanggal Order' : 'Order Date'}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 700 }}>{fmtDate(po.orderDate)}</div>
        </div>

        <div className="card" style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>
            {locale === 'id' ? 'Estimasi Tiba' : 'Expected Delivery'}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 700 }}>{fmtDate(po.expectedDeliveryDate)}</div>
        </div>

        <div className="card" style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>
            {locale === 'id' ? 'Total Nilai PO' : 'Total PO Amount'}
          </div>
          <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
            {fmtCurrency(po.totalAmount)}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>
            {locale === 'id' ? 'Dipesan / Diterima' : 'Ordered / Received'}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
            {totalOrdered.toLocaleString()} / <span style={{ color: 'var(--color-success)' }}>{totalReceived.toLocaleString()}</span>
          </div>
        </div>

        <div className="card" style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>
            {locale === 'id' ? 'Diretur (PRET)' : 'Returned (PRET)'}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 700, color: totalReturned > 0 ? 'var(--color-danger)' : 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            {totalReturned > 0 ? `-${totalReturned.toLocaleString()}` : '0'}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>
            {locale === 'id' ? 'Net Diterima' : 'Net Received'}
          </div>
          <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>
            {totalNetReceived.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'items' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('items')}
        >
          {locale === 'id' ? `📋 Item PO (${po.lines.length})` : `📋 PO Items (${po.lines.length})`}
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'receipts' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('receipts')}
        >
          {locale === 'id' ? `🚚 Penerimaan GRN (${po.receipts.length})` : `🚚 Receipts GRN (${po.receipts.length})`}
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'returns' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('returns')}
        >
          {locale === 'id' ? `🔄 Riwayat Retur (${po.returns?.length || 0})` : `🔄 Returns History (${po.returns?.length || 0})`}
        </button>
      </div>

      {/* Tab 1: Item PO Table */}
      {activeTab === 'items' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>{locale === 'id' ? 'Rincian Barang & Rekonsiliasi Penerimaan' : 'Item Details & Receipt Reconciliation'}</h3>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {po.lines.length} {locale === 'id' ? 'baris barang' : 'line items'}
            </span>
          </div>
          <div className="table-responsive">
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>#</th>
                  <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                  <th>SKU</th>
                  <th>{locale === 'id' ? 'Satuan' : 'UoM'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Dipesan' : 'Qty Ordered'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Diterima' : 'Qty Received'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Diretur' : 'Qty Returned'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Net' : 'Net Qty'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Pajak' : 'Tax'}</th>
                  <th style={{ textAlign: 'right' }}>Subtotal</th>
                  <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Status Terima' : 'Receipt Status'}</th>
                </tr>
              </thead>
              <tbody>
                {po.lines.slice((linesPage - 1) * linesPageSize, linesPage * linesPageSize).map((line, idx) => {
                  const actualIdx = (linesPage - 1) * linesPageSize + idx;
                  const rcv = line.receiptLines?.reduce((s, r) => s + r.qtyReceived, 0) ?? line.qtyReceived ?? 0;
                  const ret = line.qtyReturned ?? 0;
                  const net = line.qtyNetReceived ?? Math.max(0, rcv - ret);
                  const full = rcv >= line.qtyOrdered;
                  const partial = rcv > 0 && !full;

                  const baseUom = line.product?.baseUom;

                  return (
                    <tr key={line.id}>
                      <td style={{ color: 'var(--text-muted)' }}>{actualIdx + 1}</td>
                      <td>
                        <strong>{line.product?.name || line.productId}</strong>
                        {line.variant && (
                          <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontWeight: 600, marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span>🧩</span>
                            <span>{line.variant.variantName || line.variant.sku}</span>
                          </div>
                        )}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                        {line.variant?.sku || line.product?.sku || '-'}
                      </td>
                      <td>
                        <span className="badge badge-neutral">{line.uom?.code || line.uom?.name || baseUom?.code || '-'}</span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                        <div style={{ fontSize: '13px', fontWeight: 700 }}>
                          {Number(line.qtyOrdered).toLocaleString()} {line.uom?.code || line.uom?.name || baseUom?.code || ''}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                        {Number(rcv).toLocaleString()} {line.uom?.code || line.uom?.name || baseUom?.code || ''}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: ret > 0 ? 'var(--color-danger)' : 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {ret > 0 ? `-${Number(ret).toLocaleString()}` : '0'}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>
                        {Number(net).toLocaleString()}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(line.unitPrice)}</td>
                      <td style={{ textAlign: 'right' }}>{line.taxRate}%</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                        {fmtCurrency(line.subtotal)}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {full ? (
                          <span className="badge badge-success">{locale === 'id' ? '✓ Penuh' : '✓ Full'}</span>
                        ) : partial ? (
                          <span className="badge badge-warning">{locale === 'id' ? 'Sebagian' : 'Partial'}</span>
                        ) : (
                          <span className="badge badge-neutral">{locale === 'id' ? 'Belum' : 'Pending'}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ backgroundColor: 'var(--bg-subtle)', fontWeight: 700 }}>
                  <td colSpan={10} style={{ textAlign: 'right', fontSize: '14px' }}>
                    {locale === 'id' ? 'Total Nilai PO:' : 'Total PO Value:'}
                  </td>
                  <td style={{ textAlign: 'right', fontSize: '15px', color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                    {fmtCurrency(po.totalAmount)}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
          {po.lines.length > 0 && (
            <Pagination
              currentPage={linesPage}
              totalItems={po.lines.length}
              pageSize={linesPageSize}
              onPageChange={setLinesPage}
              onPageSizeChange={setLinesPageSize}
              itemLabel={locale === 'id' ? 'item' : 'items'}
            />
          )}
        </div>
      )}

      {/* Tab 2: Receipts (GRN) */}
      {activeTab === 'receipts' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>{locale === 'id' ? 'Surat Penerimaan Barang (GRN) Terkait' : 'Linked Goods Receipt Notes (GRN)'}</h3>
            <Link href={`/procurement/receipts?poId=${po.id}`} className="btn btn-primary btn-sm">
              {locale === 'id' ? '+ Terima Barang Baru' : '+ New Goods Receipt'}
            </Link>
          </div>
          {po.receipts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)', fontSize: '13px' }}>
              {locale === 'id' ? 'Belum ada surat penerimaan barang (GRN) untuk PO ini.' : 'No goods receipt notes (GRN) recorded for this PO yet.'}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="data-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>No. GRN</th>
                    <th>{locale === 'id' ? 'Gudang Tujuan' : 'Destination Warehouse'}</th>
                    <th>{locale === 'id' ? 'Tanggal Penerimaan' : 'Received Date'}</th>
                    <th>{locale === 'id' ? 'Jumlah Baris Item' : 'Total Items'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody>
                  {po.receipts.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong style={{ color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                          {r.receiptNumber || r.id.slice(0, 12)}
                        </strong>
                      </td>
                      <td>{r.warehouse ? `${r.warehouse.name} (${r.warehouse.code})` : '-'}</td>
                      <td>{fmtDate(r.receivedDate)}</td>
                      <td>
                        <span className="badge badge-neutral">{r.lines.length} {locale === 'id' ? 'item' : 'items'}</span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <Link
                          href={`/procurement/returns?receiptId=${r.id}`}
                          className="btn btn-secondary btn-xs"
                        >
                          {locale === 'id' ? '🔄 Retur dari GRN Ini' : '🔄 Return from this GRN'}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Purchase Returns */}
      {activeTab === 'returns' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                {locale === 'id' ? 'Riwayat Retur Pembelian (Purchase Returns)' : 'Purchase Returns History'}
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {locale === 'id'
                  ? 'Barang yang dikembalikan ke supplier yang tercatat dari GRN pada PO ini.'
                  : 'Items returned to vendor recorded from GRNs on this PO.'}
              </p>
            </div>
            <Link href="/procurement/returns" className="btn btn-secondary btn-sm">
              {locale === 'id' ? 'Buka Modul Retur ↗' : 'Open Returns Module ↗'}
            </Link>
          </div>
          {!po.returns || po.returns.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)', fontSize: '13px' }}>
              {locale === 'id' ? 'Tidak ada riwayat retur untuk PO ini.' : 'No return history for this PO.'}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="data-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'No. Dokumen Retur' : 'Return Doc No.'}</th>
                    <th>{locale === 'id' ? 'Tanggal Retur' : 'Return Date'}</th>
                    <th>{locale === 'id' ? 'Gudang Asal' : 'Origin Warehouse'}</th>
                    <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                    <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty Diretur' : 'Qty Returned'}</th>
                    <th>{locale === 'id' ? 'Alasan / Keterangan' : 'Reason / Notes'}</th>
                  </tr>
                </thead>
                <tbody>
                  {po.returns.map((ret) => (
                    <tr key={ret.id}>
                      <td>
                        <strong style={{ color: 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
                          {ret.returnNumber}
                        </strong>
                      </td>
                      <td>{fmtDate(ret.date)}</td>
                      <td>{ret.warehouseName || '-'}</td>
                      <td><strong>{ret.productName}</strong></td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
                        -{Number(ret.quantity).toLocaleString()}
                      </td>
                      <td style={{ color: 'var(--text-muted)' }}>{ret.notes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Notes */}
      {po.notes && (
        <div className="card" style={{ padding: '16px 20px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>
            {locale === 'id' ? 'Catatan PO' : 'PO Notes'}
          </div>
          <div style={{ fontSize: '13px', lineHeight: 1.6 }}>{po.notes}</div>
        </div>
      )}

      {/* Close PO Modal */}
      {closeModalOpen && (
        <ModalPortal isOpen={closeModalOpen} onClose={() => setCloseModalOpen(false)}>
          <div className="card" style={{ maxWidth: '480px', width: '96vw', padding: '24px', boxShadow: 'var(--shadow-xl)' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px' }}>
              {locale === 'id' ? 'Tutup Purchase Order (Close PO)' : 'Close Purchase Order'}
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              {locale === 'id'
                ? 'Menutup PO akan mengubah status menjadi CLOSED. Digunakan jika barang sudah selesai diterima atau sisa barang tidak akan dikirim lagi oleh supplier.'
                : 'Closing this PO will change its status to CLOSED. Used when items are fully received or remaining balance will not be delivered by vendor.'}
            </p>
            <form onSubmit={handleClosePO} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">{locale === 'id' ? 'Alasan / Catatan Penutupan' : 'Close Reason / Notes'}</label>
                <textarea
                  className="form-control"
                  rows={3}
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder={locale === 'id' ? 'Contoh: Seluruh pesanan telah diterima / sisa kuantiti dibatalkan oleh supplier...' : 'e.g. All orders fulfilled / remainder canceled by supplier...'}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={closingPo}
                  onClick={() => {
                    setCloseModalOpen(false);
                    setCloseNotes('');
                  }}
                >
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={closingPo}>
                  {closingPo ? (locale === 'id' ? 'Menutup PO...' : 'Closing PO...') : (locale === 'id' ? 'Konfirmasi Tutup PO' : 'Confirm Close PO')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={confirmModalState.isOpen}
        onClose={() => setConfirmModalState((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmModalState.onConfirm}
        title={confirmModalState.title}
        message={confirmModalState.message}
        variant={confirmModalState.variant}
        confirmLabel={confirmModalState.confirmLabel}
      />
    </div>
  );
}