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
import { StatCard } from '@/components/common/StatCard';

interface SalesReturnLineItem {
  id: string;
  productId: string;
  lotId?: string | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  product?: { id: string; name: string; sku: string };
  lot?: { lotNumber: string };
}

interface SalesReturnItem {
  id: string;
  returnNumber: string;
  returnDate: string;
  reason: string;
  refundAmount: number;
  status: string;
  notes?: string;
  createdAt: string;
  outlet?: { id: string; name: string };
  salesOrder?: {
    id: string;
    orderNumber: string;
    customer?: { id: string; name: string; phone?: string };
    totalAmount: number;
  };
  cashier?: { id: string; displayName: string };
  authorizedBySupervisor?: { id: string; displayName: string; email: string };
  refundPaymentMethod?: { id: string; name: string; type: string };
  lines: SalesReturnLineItem[];
}

interface ReturnLineInput {
  salesOrderLineId: string;
  productId: string;
  productName: string;
  sku: string;
  unitPrice: number;
  orderedQty: number;
  alreadyReturnedQty: number;
  returnableQty: number;
  returnQty: number;
  lotId?: string | null;
}

function SalesReturnsContent() {
  const { locale, t } = useI18n();
  const { showToast } = useToast();
  const { activeOutlet, selectedOutletIds } = useAuth();
  const searchParams = useSearchParams();
  const initialOrderId = searchParams.get('orderId') || '';

  const [returns, setReturns] = useState<SalesReturnItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  // Create Return Modal State
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [completedOrders, setCompletedOrders] = useState<any[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [selectedOrderDetails, setSelectedOrderDetails] = useState<any | null>(null);
  const [returnLines, setReturnLines] = useState<ReturnLineInput[]>([]);
  const [returnReason, setReturnReason] = useState('Barang Cacat / Rusak');
  const [refundPaymentMethodId, setRefundPaymentMethodId] = useState('');
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  // Supervisor list for PIN authorization
  const [supervisors, setSupervisors] = useState<any[]>([]);
  const [supervisorUserId, setSupervisorUserId] = useState('');
  const [supervisorPin, setSupervisorPin] = useState('');
  const [returnNotes, setReturnNotes] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);

  // Detail Modal State
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedReturn, setSelectedReturn] = useState<SalesReturnItem | null>(null);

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
    setLoading(true);
    try {
      // ANM-24: daftar retur mengikuti outlet tercentang di Header (dikirim via header X-Selected-Outlet-Ids)
      const [resReturns, resMethods, resSups] = await Promise.all([
        api.get<SalesReturnItem[]>('/pos/returns'),
        api.get<any[]>('/company/payment-methods').catch(() => api.get<any[]>('/master-data/payment-methods')).catch(() => []),
        api.get<any[]>('/company/supervisors').catch(() => []),
      ]);
      setReturns(Array.isArray(resReturns) ? resReturns : []);
      const methods = Array.isArray(resMethods) ? resMethods : (resMethods as any)?.data || [];
      setPaymentMethods(methods.filter((m: any) => m.isActive !== false));
      const sups = Array.isArray(resSups) ? resSups : (resSups as any)?.data || [];
      setSupervisors(sups);
      if (methods.length > 0 && !refundPaymentMethodId) {
        setRefundPaymentMethodId(methods[0].id);
      }
    } catch {
      setReturns([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeOutlet?.id, selectedOutletIds.join(',')]);

  // If orderId is provided in URL, auto-open return modal for that order
  useEffect(() => {
    if (initialOrderId) {
      handleOpenCreateModal(initialOrderId);
    }
  }, [initialOrderId]);

  const loadCompletedOrders = async () => {
    try {
      const outletParam = activeOutlet && activeOutlet.id !== 'ALL' ? `&outletId=${activeOutlet.id}` : '';
      const res = await api.get<any[]>(`/pos/orders?status=COMPLETED${outletParam}`);
      const list = Array.isArray(res) ? res : (res as any)?.data || [];
      setCompletedOrders(list);
    } catch {
      setCompletedOrders([]);
    }
  };

  const handleSelectOrderForReturn = async (orderId: string) => {
    setSelectedOrderId(orderId);
    if (!orderId) {
      setSelectedOrderDetails(null);
      setReturnLines([]);
      return;
    }

    try {
      const order = await api.get<any>(`/pos/orders/${orderId}`);
      setSelectedOrderDetails(order);

      // Build returnable lines with existing returns deducted
      const existingReturns = order.returns || [];
      const lines: ReturnLineInput[] = (order.lines || []).map((line: any) => {
        const lineProdId = line.productId || line.product?.id;
        let returnedQty = 0;
        for (const ret of existingReturns) {
          if (ret.lines) {
            for (const rl of ret.lines) {
              if (rl.productId === lineProdId || rl.salesOrderLineId === line.id) {
                returnedQty += Number(rl.quantity || 0);
              }
            }
          }
        }
        const returnableQty = Math.max(0, Number(line.quantity || 0) - returnedQty);
        return {
          salesOrderLineId: line.id,
          productId: lineProdId,
          productName: line.product?.name || 'Produk',
          sku: line.product?.sku || '-',
          unitPrice: Number(line.unitPrice || 0),
          orderedQty: Number(line.quantity || 0),
          alreadyReturnedQty: returnedQty,
          returnableQty,
          returnQty: 0,
          lotId: line.lotId || null,
        };
      });

      setReturnLines(lines);
    } catch (e: any) {
      showToast(e.message || (locale === 'id' ? 'Gagal memuat rincian pesanan penjualan' : 'Failed to load sales order details'), 'error');
    }
  };

  const handleOpenCreateModal = (presetOrderId?: string) => {
    loadCompletedOrders();
    loadSupervisors();
    setReturnReason('Barang Cacat / Rusak');
    setSupervisorUserId('');
    setSupervisorPin('');
    setReturnNotes('');
    setCreateModalOpen(true);
    if (presetOrderId) {
      handleSelectOrderForReturn(presetOrderId);
    } else {
      setSelectedOrderId('');
      setSelectedOrderDetails(null);
      setReturnLines([]);
    }
  };

  const calculateTotalRefund = () => {
    return returnLines.reduce((sum, line) => sum + (line.returnQty * line.unitPrice), 0);
  };

  const handleProcessReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderId) {
      showToast((locale === 'id' ? 'Pilih Pesanan Penjualan yang akan diretur' : 'Select the Sales Order to return'), 'error');
      return;
    }

    const activeLines = returnLines.filter((l) => l.returnQty > 0);
    if (activeLines.length === 0) {
      showToast((locale === 'id' ? 'Tentukan jumlah retur minimal 1 unit untuk salah satu barang' : 'Set a return quantity of at least 1 unit for one of the items'), 'error');
      return;
    }

    for (const l of activeLines) {
      if (l.returnQty > l.returnableQty) {
        showToast(`Jumlah retur untuk ${l.productName} (${l.returnQty}) melebihi kuota retur yang tersedia (${l.returnableQty})`, 'error');
        return;
      }
    }

    if (!supervisorPin.trim()) {
      showToast((locale === 'id' ? 'PIN Supervisor wajib dimasukkan untuk otorisasi retur barang' : 'Supervisor PIN is required to authorize the goods return'), 'error');
      return;
    }

    if (supervisors.length > 0 && !supervisorUserId) {
      showToast((locale === 'id' ? 'Pilih User Supervisor yang memberikan otorisasi' : 'Select the authorizing Supervisor user'), 'error');
      return;
    }

    setSubmittingReturn(true);
    try {
      await api.post('/pos/orders/return', {
        salesOrderId: selectedOrderId,
        reason: returnReason,
        refundPaymentMethodId: refundPaymentMethodId || undefined,
        supervisorPin,
        supervisorUserId: supervisorUserId || undefined,
        notes: returnNotes || undefined,
        lines: activeLines.map((l) => ({
          salesOrderLineId: l.salesOrderLineId,
          productId: l.productId,
          quantity: l.returnQty,
          unitPrice: l.unitPrice,
          lotId: l.lotId || undefined,
          notes: returnReason,
        })),
      });

      showToast(locale === 'id' ? 'Retur penjualan berhasil diproses! Stok telah dikembalikan ke gudang.' : 'Sales return processed successfully! Stock restocked to warehouse.', 'success');
      setCreateModalOpen(false);
      await loadData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memproses retur penjualan' : 'Failed to process sales return'), 'error');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const fmtCurrency = (v: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    })
      .format(Number(v || 0))
      .replace(/\u00a0/g, ' ');
  const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleString(currencyLocale, { dateStyle: 'medium', timeStyle: 'short' }) : '-';

  const totalRefundAmountAll = returns.reduce((s, r) => s + Number(r.refundAmount || 0), 0);
  const totalItemsReturnedAll = returns.reduce((s, r) => s + (r.lines ? r.lines.reduce((sl, l) => sl + Number(l.quantity || 0), 0) : 0), 0);

  const filteredReturns = returns.filter((r) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      r.returnNumber.toLowerCase().includes(q) ||
      r.salesOrder?.orderNumber?.toLowerCase().includes(q) ||
      r.salesOrder?.customer?.name?.toLowerCase().includes(q) ||
      r.reason.toLowerCase().includes(q) ||
      r.cashier?.displayName?.toLowerCase().includes(q) ||
      r.authorizedBySupervisor?.displayName?.toLowerCase().includes(q)
    );
  });

  const paginatedReturns = filteredReturns.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div className="breadcrumbs" style={{ display: 'flex', gap: '8px', fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>
            <span>{t('nav.salesOperations')}</span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{t('nav.salesReturns')}</span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '6px' }}>{t('nav.salesReturns')}</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
            {locale === 'id'
              ? 'Kelola pengembalian barang dari pelanggan, pemulihan stok gudang, dan otorisasi refund kasir.'
              : 'Manage customer sales returns, warehouse stock restorations, and cashier refund authorizations.'}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px' }}>
          <button type="button" className="btn btn-primary" onClick={() => handleOpenCreateModal()}>
            {locale === 'id' ? 'Proses Retur Penjualan Baru' : 'Process New Sales Return'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
        <StatCard
          label={<>{locale === 'id' ? 'TOTAL NILAI RETUR (REFUND)' : 'TOTAL REFUND VALUE'}</>}
          value={<>{fmtCurrency(totalRefundAmountAll)}</>}
          hint={<>{returns.length} {locale === 'id' ? 'transaksi retur tercatat' : 'returns recorded'}</>}
        />
        <StatCard
          label={<>{locale === 'id' ? 'TOTAL KUANTITAS BARANG DIRETUR' : 'TOTAL ITEMS RETURNED'}</>}
          value={<>{totalItemsReturnedAll} Unit</>}
          hint={<>{locale === 'id' ? 'Stok otomatis dikembalikan ke gudang' : 'Restocked to warehouse inventory'}</>}
        />
        <StatCard
          label={<>{locale === 'id' ? 'STATUS OTORISASI SUPERVISOR' : 'SUPERVISOR AUTHORIZATION'}</>}
          value={<>100% Terverifikasi</>}
          hint={<>{locale === 'id' ? 'Setiap retur diaudit dengan PIN Supervisor' : 'All returns validated with PIN'}</>}
        />
      </div>

      {/* Filter & Search Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: '260px' }}>
            <input
              type="text"
              className="form-control"
              placeholder={locale === 'id' ? 'Cari no. retur, no. pesanan, nama pelanggan, alasan, kasir...' : 'Search return #, order #, customer, reason...'}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>
          <button type="button" className="btn btn-secondary" onClick={loadData}>
            Refresh
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
            Memuat riwayat retur penjualan...
          </div>
        ) : filteredReturns.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <div style={{ fontSize: '32px', marginBottom: '8px' }}>📦</div>
            <div style={{ fontWeight: 600, fontSize: '15px' }}>
              {search ? (locale === 'id' ? "Tidak ada retur penjualan yang cocok dengan pencarian" : "No sales returns match the search") : (locale === 'id' ? "Belum ada riwayat retur penjualan tercatat" : "No sales returns recorded yet")}
            </div>
            <div style={{ fontSize: '13px', marginTop: '4px' }}>
              {(locale === 'id' ? "Klik tombol \"Proses Retur Penjualan Baru\" di atas untuk mencatat pengembalian barang dari pelanggan." : "Click \"Process New Sales Return\" above to record goods returned by a customer.")}
            </div>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table" style={{ margin: 0 }}>
              <thead>
                <tr>
                  <th>{locale === 'id' ? 'No. Retur' : 'Return #'}</th>
                  <th>{locale === 'id' ? 'No. Pesanan Penjualan (SO)' : 'Sales Order #'}</th>
                  <th>{locale === 'id' ? 'Pelanggan' : 'Customer'}</th>
                  <th>{locale === 'id' ? 'Waktu Retur' : 'Return Date'}</th>
                  <th>{locale === 'id' ? 'Alasan Retur' : 'Reason'}</th>
                  <th>{locale === 'id' ? 'Total Item' : 'Items'}</th>
                  <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nominal Refund' : 'Refund Amount'}</th>
                  <th>{locale === 'id' ? 'Otorisasi Supervisor' : 'Authorized By'}</th>
                  <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedReturns.map((ret) => {
                  const totalUnits = ret.lines ? ret.lines.reduce((s, l) => s + Number(l.quantity || 0), 0) : 0;
                  return (
                    <tr key={ret.id}>
                      <td>
                        <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--brand-ocean)' }}>{ret.returnNumber}</strong>
                        {ret.outlet?.name && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{ret.outlet.name}</div>
                        )}
                      </td>
                      <td>
                        <Link
                          href={`/sales/orders?search=${ret.salesOrder?.orderNumber || ''}`}
                          style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, textDecoration: 'underline' }}
                        >
                          {ret.salesOrder?.orderNumber || '-'}
                        </Link>
                      </td>
                      <td>
                        <strong>{ret.salesOrder?.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong>
                        {ret.salesOrder?.customer?.phone && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{ret.salesOrder.customer.phone}</div>
                        )}
                      </td>
                      <td>{fmtDate(ret.returnDate || ret.createdAt)}</td>
                      <td>
                        <span className="badge badge-warning" style={{ fontWeight: 600 }}>
                          {ret.reason}
                        </span>
                      </td>
                      <td>
                        <strong>{totalUnits} Unit</strong>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{ret.lines?.length || 0} SKU</div>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
                        {fmtCurrency(ret.refundAmount)}
                        {ret.refundPaymentMethod?.name && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 'normal' }}>
                            via {ret.refundPaymentMethod.name}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontSize: '12px' }}>
                          ✓ {ret.authorizedBySupervisor?.displayName || ret.authorizedBySupervisor?.email || 'Supervisor'}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Kasir:' : 'Cashier:'} {ret.cashier?.displayName || '-'}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <ActionMenu
                          items={[
                            {
                              label: locale === 'id' ? 'Lihat Detail Retur' : 'View Return Details',
                              onClick: () => {
                                setSelectedReturn(ret);
                                setDetailModalOpen(true);
                              },
                            },
                            {
                              label: locale === 'id' ? 'Cetak Bukti Retur' : 'Print Return Note',
                              onClick: () => {
                                setSelectedReturn(ret);
                                setDetailModalOpen(true);
                                setTimeout(() => window.print(), 300);
                              },
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          currentPage={currentPage}
          totalItems={filteredReturns.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
        />
      </div>

      {/* MODAL 1: PROSES RETUR PENJUALAN BARU */}
      <ModalPortal isOpen={createModalOpen} onClose={() => setCreateModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '800px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>
              {locale === 'id' ? 'Proses Retur Penjualan & Pengembalian Barang' : 'Process Sales Return'}
            </h3>
            <button className="btn btn-ghost" onClick={() => setCreateModalOpen(false)}>✕</button>
          </div>

          <form onSubmit={handleProcessReturnSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                Pilih Pesanan Penjualan (Sales Order) <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <SearchableSelect
                options={completedOrders.map((o) => ({
                  value: o.id,
                  label: `#${o.orderNumber} - ${o.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')} (${fmtCurrency(o.totalAmount)})`,
                  subLabel: `${locale === 'id' ? 'Tgl' : 'Date'}: ${new Date(o.createdAt).toLocaleDateString()} • ${locale === 'id' ? 'Kasir' : 'Cashier'}: ${o.cashier?.displayName || '-'}`,
                }))}
                value={selectedOrderId}
                onChange={handleSelectOrderForReturn}
                placeholder={locale === 'id' ? "-- Pilih atau cari No. Pesanan Penjualan (SO) --" : "-- Select or search Sales Order No. (SO) --"}
                searchPlaceholder={locale === 'id' ? "Ketik no pesanan atau pelanggan..." : 'Type order no. or customer...'}
              />
            </div>

            {selectedOrderDetails && (
              <div style={{ background: 'var(--bg-secondary)', padding: '12px', borderRadius: '8px', fontSize: '13px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' }}>
                  <div>{locale === 'id' ? "Pelanggan:" : "Customer:"} <strong>{selectedOrderDetails.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong></div>
                  <div>Outlet: <strong>{selectedOrderDetails.outlet?.name || '-'}</strong></div>
                  <div>{locale === 'id' ? "Total Pesanan:" : "Order Total:"} <strong>{fmtCurrency(selectedOrderDetails.totalAmount)}</strong></div>
                  <div>Status: <span className="badge badge-success">{selectedOrderDetails.status}</span></div>
                </div>
              </div>
            )}

            {returnLines.length > 0 && (
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '8px' }}>
                  {locale === 'id' ? "Daftar Barang & Kuantitas yang Diretur:" : "Returned Items & Quantities:"}
                </label>
                <div style={{ border: '1px solid var(--border-subtle)', borderRadius: '8px', overflow: 'hidden' }}>
                  <table className="data-table" style={{ margin: 0 }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Item Produk' : 'Product Item'}</th>
                        <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Jml Dibeli' : 'Purchased Qty'}</th>
                        <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Sisa Retur' : 'Remaining Returnable'}</th>
                        <th style={{ width: '130px', textAlign: 'center' }}>{locale === 'id' ? 'Jml Retur' : 'Return Qty'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal Refund' : 'Refund Subtotal'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {returnLines.map((line, idx) => (
                        <tr key={line.salesOrderLineId}>
                          <td>
                            <strong>{line.productName}</strong>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SKU: {line.sku}</div>
                          </td>
                          <td style={{ textAlign: 'center' }}>{line.orderedQty}</td>
                          <td style={{ textAlign: 'center', color: line.returnableQty > 0 ? 'var(--color-success)' : 'var(--text-muted)' }}>
                            <strong>{line.returnableQty}</strong> unit
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="number"
                              className="form-control"
                              style={{ width: '90px', textAlign: 'center', margin: '0 auto', padding: '4px' }}
                              min={0}
                              max={line.returnableQty}
                              disabled={line.returnableQty === 0}
                              value={line.returnQty}
                              onChange={(e) => {
                                const val = Math.max(0, Math.min(line.returnableQty, Number(e.target.value) || 0));
                                setReturnLines((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, returnQty: val } : item)),
                                );
                              }}
                            />
                          </td>
                          <td style={{ textAlign: 'right' }}>{fmtCurrency(line.unitPrice)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: line.returnQty > 0 ? 'var(--color-danger)' : 'var(--text-muted)' }}>
                            {fmtCurrency(line.returnQty * line.unitPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                  <div style={{ background: 'var(--color-danger-bg)', padding: '10px 16px', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                    <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Total Nilai Refund:" : "Total Refund Value:"} </span>
                    <strong style={{ fontSize: '18px', color: 'var(--color-danger)', marginLeft: '8px' }}>
                      {fmtCurrency(calculateTotalRefund())}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Alasan Retur Barang <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <select
                  className="form-control"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  required
                >
                  <option value="Barang Cacat / Rusak">{locale === 'id' ? "Barang Cacat / Rusak" : "Defective / Damaged Goods"}</option>
                  <option value="Salah Beli / Tidak Cocok">{locale === 'id' ? "Salah Beli / Tidak Cocok" : "Wrong Purchase / Not Suitable"}</option>
                  <option value="Kadaluarsa / Expired">Kadaluarsa / Expired</option>
                  <option value="Kelebihan Kirim / Batal">{locale === 'id' ? "Kelebihan Kirim / Batal Sebagian" : "Over-Delivery / Partial Cancellation"}</option>
                  <option value={locale === 'id' ? "Lainnya" : 'Others'}>Alasan Lainnya</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Metode Pengembalian Dana (Refund)
                </label>
                <select
                  className="form-control"
                  value={refundPaymentMethodId}
                  onChange={(e) => setRefundPaymentMethodId(e.target.value)}
                >
                  <option value="">{locale === 'id' ? "-- Tanpa Refund Kas (Deposit / TOP) --" : "-- No Cash Refund (Deposit / TOP) --"}</option>
                  {paymentMethods.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.type})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                {locale === 'id' ? "Catatan Retur Tambahan" : "Additional Return Notes"}
              </label>
              <textarea
                className="form-control"
                rows={2}
                placeholder={locale === 'id' ? "Keterangan kondisi fisik barang, batch/lot yang ditarik, dsb..." : "Physical condition of goods, recalled batch/lot, etc..."}
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
              />
            </div>

            <div style={{ background: 'var(--color-info-bg)', border: '1px solid rgba(59, 130, 246, 0.2)', padding: '12px', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--brand-ocean)', marginBottom: '4px' }}>
                  Pilih Supervisor / Otorisator <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <select
                  className="form-control"
                  value={supervisorUserId}
                  onChange={(e) => setSupervisorUserId(e.target.value)}
                  required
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
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--brand-ocean)', marginBottom: '4px' }}>
                  PIN Otorisasi Supervisor <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <input
                  type="password"
                  className="form-control"
                  required
                  placeholder={locale === 'id' ? "Masukkan 6 digit PIN Supervisor..." : 'Enter 6-digit Supervisor PIN...'}
                  value={supervisorPin}
                  onChange={(e) => setSupervisorPin(e.target.value)}
                  maxLength={10}
                />
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Otorisasi supervisor diperlukan untuk memvalidasi pemotongan penjualan dan restock inventori." : "Supervisor authorization is required to validate the sales deduction and inventory restock."}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setCreateModalOpen(false)}>
                {locale === 'id' ? "Batal" : "Cancel"}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submittingReturn || returnLines.every((l) => l.returnQty === 0)}
              >
                {submittingReturn ? (locale === 'id' ? 'Memproses Retur...' : 'Processing Return...') : (locale === 'id' ? '✓ Konfirmasi & Restock Barang' : '✓ Confirm & Restock Goods')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* MODAL 2: DETAIL RETUR PENJUALAN & PRINT */}
      <ModalPortal isOpen={detailModalOpen && !!selectedReturn} onClose={() => setDetailModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '700px' }}>
          {selectedReturn && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>
                    Bukti Retur Penjualan #{selectedReturn.returnNumber}
                  </h3>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Tgl: {fmtDate(selectedReturn.returnDate || selectedReturn.createdAt)}
                  </div>
                </div>
                <button className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>✕</button>
              </div>

              <div className="printable-a4" style={{ background: '#ffffff', color: '#000000', padding: '16px', borderRadius: '8px' }}>
                <div style={{ textAlign: 'center', borderBottom: '2px solid #000', paddingBottom: '8px', marginBottom: '14px' }}>
                  <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, textTransform: 'uppercase' }}>
                    {locale === 'id' ? 'NOTA RETUR PENJUALAN' : 'SALES RETURN CREDIT MEMO'}
                  </h2>
                  <div style={{ fontSize: '12px', fontWeight: 700 }}>#{selectedReturn.returnNumber}</div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', padding: '10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', marginBottom: '14px' }}>
                  <div>
                    <div><strong>Customer:</strong> {selectedReturn.salesOrder?.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</div>
                    <div><strong>No. Order:</strong> #{selectedReturn.salesOrder?.orderNumber || '-'}</div>
                    <div><strong>Tgl Retur:</strong> {fmtDate(selectedReturn.returnDate || selectedReturn.createdAt)}</div>
                  </div>
                  <div>
                    <div><strong>Alasan:</strong> {selectedReturn.reason || (locale === 'id' ? 'Klaim Retur' : 'Return Claim')}</div>
                    <div><strong>Status:</strong> {selectedReturn.status}</div>
                    <div><strong>Otorisator:</strong> {selectedReturn.authorizedBySupervisor?.displayName || selectedReturn.authorizedBySupervisor?.email || 'Supervisor'}</div>
                  </div>
                </div>

                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', marginBottom: '14px' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-card-subtle)', borderTop: '1px solid #000', borderBottom: '1px solid #000' }}>
                      <th style={{ padding: '6px 8px', textAlign: 'left' }}>{locale === 'id' ? 'Item Produk' : 'Product Item'}</th>
                      <th style={{ padding: '6px 8px', textAlign: 'center', width: '80px' }}>{locale === 'id' ? 'Jumlah' : 'Quantity'}</th>
                      <th style={{ padding: '6px 8px', textAlign: 'right', width: '120px' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                      <th style={{ padding: '6px 8px', textAlign: 'right', width: '120px' }}>Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedReturn.lines || []).map((line) => (
                      <tr key={line.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '6px 8px' }}>
                          <strong>{line.product?.name || 'Produk'}</strong>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>SKU: {line.product?.sku || '-'}</div>
                        </td>
                        <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 700 }}>{line.quantity} {(line as any).uom?.name || (line as any).uom?.code || (line.product as any)?.baseUom?.name || (line.product as any)?.baseUom?.code || 'Unit'}</td>
                        <td style={{ padding: '6px 8px', textAlign: 'right' }}>{fmtCurrency(line.unitPrice)}</td>
                        <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, color: 'var(--color-danger-text)' }}>
                          {fmtCurrency(line.subtotal || line.quantity * line.unitPrice)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ borderTop: '2px solid #000', fontWeight: 700 }}>
                      <td colSpan={3} style={{ padding: '8px', textAlign: 'right' }}>Total Pengembalian Dana:</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontSize: '13px', color: 'var(--color-danger-text)' }}>
                        {fmtCurrency(selectedReturn.refundAmount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>

                {selectedReturn.notes && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                    <strong>{locale === 'id' ? "Catatan:" : "Notes:"}</strong> {selectedReturn.notes}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', textAlign: 'center', marginTop: '24px', fontSize: '11px' }}>
                  <div>
                    <div>{locale === 'id' ? "Diserahkan Oleh," : "Handed Over By,"}</div>
                    <div style={{ height: '45px' }} />
                    <div style={{ borderTop: '1px solid #000', margin: '0 10px', fontWeight: 700 }}>{locale === 'id' ? "( Pelanggan )" : "( Customer )"}</div>
                  </div>
                  <div>
                    <div>{locale === 'id' ? "Diterima Petugas," : "Received by Staff,"}</div>
                    <div style={{ height: '45px' }} />
                    <div style={{ borderTop: '1px solid #000', margin: '0 10px', fontWeight: 700 }}>( {locale === 'id' ? 'Admin / Kasir' : 'Admin / Cashier'} )</div>
                  </div>
                  <div>
                    <div>{locale === 'id' ? "Disetujui Oleh," : "Approved By,"}</div>
                    <div style={{ height: '45px' }} />
                    <div style={{ borderTop: '1px solid #000', margin: '0 10px', fontWeight: 700 }}>( Supervisor )</div>
                  </div>
                </div>
              </div>

              <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                  {locale === 'id' ? "Cetak Bukti Retur" : "Print Return Receipt"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>
                  {locale === 'id' ? "Tutup" : "Close"}
                </button>
              </div>
            </div>
          )}
        </div>
      </ModalPortal>
    </div>
  );
}

export default function SalesReturnsPage() {
  return (
    <Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-muted)' }}>Memuat Retur Penjualan...</div>}>
      <SalesReturnsContent />
    </Suspense>
  );
}
