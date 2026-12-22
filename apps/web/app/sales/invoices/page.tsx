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
import { StatCard, StatGrid } from '@/components/common/StatCard';

interface CustomerItem {
  id: string;
  name: string;
  code: string;
  phone?: string;
  email?: string;
  creditLimit: number;
  allowTop: boolean;
  status?: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  paymentTerm?: { name: string; dueDays: number };
}

interface SalesInvoiceItem {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string;
  status: 'PAID' | 'PARTIALLY_PAID' | 'UNPAID' | 'OVERDUE' | 'CANCELLED' | 'VOIDED';
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  notes?: string;
  outlet?: { id: string; name: string };
  customer?: { id: string; name: string; phone?: string; email?: string; address?: string; taxId?: string; creditLimit?: number; allowTop?: boolean };
  paymentTerms?: string;
  lines?: {
    id: string;
    productId?: string;
    product?: { id: string; name: string; sku: string; baseUom?: { code: string; name: string } };
    uom?: { name: string; code?: string };
    quantity: number;
    unitPrice: number;
    discountAmount?: number;
    taxRate?: number;
    taxAmount: number;
    subtotal: number;
  }[];
  salesOrder?: {
    id?: string;
    orderNumber?: string;
    cashier?: { id?: string; displayName?: string };
    returns?: {
      id: string;
      returnNumber: string;
      status: string;
      refundAmount: number;
      lines?: {
        productId: string;
        quantity: number;
        unitPrice: number;
        subtotal: number;
      }[];
    }[];
    payments?: any[];
  };
  returns?: any[];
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
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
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

  // Pay Sales Invoice Modal State
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [invoiceToPay, setInvoiceToPay] = useState<SalesInvoiceItem | null>(null);
  const [payAmount, setPayAmount] = useState<number | ''>('');
  const [payPaymentMethodId, setPayPaymentMethodId] = useState('');
  const [payReferenceNumber, setPayReferenceNumber] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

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

  // Supervisor list for PIN authorization
  const [supervisors, setSupervisors] = useState<any[]>([]);

  // Void Invoice Modal State
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [invoiceToVoid, setInvoiceToVoid] = useState<SalesInvoiceItem | null>(null);
  const [voidSupervisorPin, setVoidSupervisorPin] = useState('');
  const [voidSupervisorUserId, setVoidSupervisorUserId] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [submittingVoid, setSubmittingVoid] = useState(false);

  // Void Payment Modal State (from Invoice Detail Drawer)
  const [voidPaymentModalOpen, setVoidPaymentModalOpen] = useState(false);
  const [paymentToVoid, setPaymentToVoid] = useState<any | null>(null);
  const [voidPaymentSupervisorPin, setVoidPaymentSupervisorPin] = useState('');
  const [voidPaymentSupervisorUserId, setVoidPaymentSupervisorUserId] = useState('');
  const [voidPaymentReason, setVoidPaymentReason] = useState('');
  const [submittingVoidPayment, setSubmittingVoidPayment] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    if (type === 'success') toast.success(message);
    else toast.error(message);
  };

  const getLineNetQty = (line: any, returns?: any[]) => {
    const lineProdId = line.productId || line.product?.id;
    let returnedQty = 0;
    if (returns && returns.length > 0) {
      for (const ret of returns) {
        if (ret.lines) {
          for (const rl of ret.lines) {
            if ((rl.salesOrderLineId && rl.salesOrderLineId === line.id) || (lineProdId && rl.productId === lineProdId)) {
              returnedQty += Number(rl.quantity) || 0;
            }
          }
        }
      }
    }
    return {
      returnedQty,
      netQty: Math.max(0, (Number(line.quantity) || 0) - returnedQty),
    };
  };

  const getInvoiceLineReturnInfo = (line: any, returns?: any[]) => {
    const lineProdId = line.productId || line.product?.id;
    let returnedQty = 0;
    if (returns && returns.length > 0) {
      for (const ret of returns) {
        if (ret.lines) {
          for (const rl of ret.lines) {
            if ((rl.salesOrderLineId && rl.salesOrderLineId === line.id) || (lineProdId && rl.productId === lineProdId)) {
              returnedQty += Number(rl.quantity) || 0;
            }
          }
        }
      }
    }
    const qty = Number(line.quantity) > 0 ? Number(line.quantity) : 1;
    const netQty = Math.max(0, Number(line.quantity) - returnedQty);

    const unitGross = Number(line.unitPrice || 0);
    const lineDisc = Number(line.discountAmount || 0);
    const netDisc = (lineDisc * netQty) / qty;
    const returnedDisc = lineDisc - netDisc;

    const netSubtotal = (Number(line.subtotal || 0) * netQty) / qty;
    const returnedSubtotal = Number(line.subtotal || 0) - netSubtotal;
    const netTax = ((Number(line.taxAmount) || 0) * netQty) / qty;
    const returnedTax = (Number(line.taxAmount) || 0) - netTax;

    const unitTax = (Number(line.taxAmount) || 0) / qty;
    const unitPriceIncTax = unitGross + unitTax;
    const netTotalIncTax = netSubtotal + netTax;
    const originalTotalIncTax = Number(line.subtotal || 0) + Number(line.taxAmount || 0);

    return {
      returnedQty,
      netQty,
      unitGross,
      unitPriceIncTax,
      lineDisc,
      netDisc,
      returnedDisc,
      returnedSubtotal,
      netSubtotal,
      netTax,
      returnedTax,
      originalTotalIncTax,
      netTotalIncTax,
    };
  };

  const getOrderNetTotal = (order: any) => {
    if (!order.lines || order.lines.length === 0) return Number(order.totalAmount) || 0;
    let netSubtotal = 0;
    let netTax = 0;
    let hasAnyReturn = false;

    for (const l of order.lines) {
      const { returnedQty, netQty } = getLineNetQty(l, order.returns);
      if (returnedQty > 0) hasAnyReturn = true;
      if (netQty > 0) {
        const qty = Number(l.quantity) || 1;
        const lineGross = netQty * (Number(l.unitPrice) || 0);
        const lineDisc = l.discountAmount ? (Number(l.discountAmount) * (netQty / qty)) : 0;
        const lineSub = Math.max(0, lineGross - lineDisc);
        const lineTax = l.taxRate ? (lineSub * Number(l.taxRate)) / 100 : (l.taxAmount ? (Number(l.taxAmount) * (netQty / qty)) : 0);
        netSubtotal += lineSub;
        netTax += lineTax;
      }
    }

    if (!hasAnyReturn) {
      return Number(order.totalAmount) || 0;
    }
    return netSubtotal + netTax;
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
      const rawList = Array.isArray(res) ? res : (res as any)?.data || [];
      // Filter strictly to ensure orders belong to this customer and are unpaid credit orders
      const ords = rawList.filter((o: any) => {
        const matchesCustomer = !o.customerId || o.customerId === customerId || o.customer?.id === customerId;
        const isNotPaid = o.paymentStatus !== 'PAID';
        const isNotVoid = o.status !== 'VOIDED' && o.status !== 'REFUNDED';
        const hasNoActiveInvoice = !o.invoices || o.invoices.length === 0 || !o.invoices.some((inv: any) => inv.status !== 'VOIDED');
        const netTotal = getOrderNetTotal(o);
        return matchesCustomer && isNotPaid && isNotVoid && hasNoActiveInvoice && netTotal > 0;
      });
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
      showNotification('error', (locale === 'id' ? 'Pembayaran ini sudah berstatus VOIDED (Dibatalkan)' : 'This payment is already VOIDED'));
      return;
    }
    setPaymentToVoid(p);
    setVoidPaymentSupervisorPin('');
    setVoidPaymentSupervisorUserId('');
    setVoidPaymentReason('');
    setVoidPaymentModalOpen(true);
  };

  const handleVoidPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentToVoid) return;
    // ANM-43: PIN hanya diminta bila kebijakan Batal Faktur/Batal Bayar TOP mewajibkan (diputuskan server).
    if (!voidPaymentReason.trim()) {
      showNotification('error', (locale === 'id' ? 'Alasan Batal Bayar wajib diisi' : 'Payment Cancellation Reason is required'));
      return;
    }
    // ANM-51: memilih supervisor opsional; server mencocokkan PIN ke approver sah (supervisorUserId hanya mempersempit).
    setSubmittingVoidPayment(true);
    try {
      await api.post(`/pos/payments/${paymentToVoid.id}/void`, {
        supervisorPin: voidPaymentSupervisorPin.trim() || undefined,
        supervisorUserId: voidPaymentSupervisorUserId || undefined,
        reason: voidPaymentReason,
      });
      showNotification('success', (locale === 'id' ? `Pembayaran #${paymentToVoid.paymentNumber} berhasil dibatalkan (VOID).` : `Payment #${paymentToVoid.paymentNumber} voided (VOID).`));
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
      showNotification('error', err.message || (locale === 'id' ? 'Gagal membatalkan pembayaran' : 'Failed to cancel payment'));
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
      showNotification('error', (locale === 'id' ? 'Pilih Pelanggan terlebih dahulu' : 'Select a customer first'));
      return;
    }
    const cust = customers.find((c) => c.id === consolidateCustomerId);
    if (cust?.status === 'BLOCKED') {
      showNotification('error', (locale === 'id' ? `Pelanggan "${cust.name}" sedang DIBLOKIR (BLOCKED). Tidak dapat menerbitkan faktur baru.` : `Customer "${cust.name}" is BLOCKED. Cannot issue a new invoice.`));
      return;
    }
    if (selectedOrderIds.length === 0) {
      showNotification('error', (locale === 'id' ? 'Pilih minimal 1 pesanan penjualan untuk digabungkan' : 'Select at least 1 sales order to consolidate'));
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

      showNotification('success', (locale === 'id' ? `Faktur Konsolidasi #${res.invoiceNumber} (${res.orderCount} Pesanan) berhasil diterbitkan!` : `Consolidated Invoice #${res.invoiceNumber} (${res.orderCount} Orders) issued!`));
      setConsolidateModalOpen(false);
      setConsolidateCustomerId('');
      setSelectedOrderIds([]);
      setUninvoicedOrders([]);
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menerbitkan faktur konsolidasi' : 'Failed to issue consolidated invoice'));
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
    setVoidSupervisorUserId('');
    setVoidReason('');
    setVoidModalOpen(true);
  };

  const handleVoidInvoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceToVoid) return;
    // ANM-43: PIN hanya diminta bila kebijakan Batal Faktur/Batal Bayar TOP mewajibkan (diputuskan server).
    if (!voidReason.trim()) {
      showNotification('error', (locale === 'id' ? 'Alasan Batal Faktur wajib diisi' : 'Invoice Cancellation Reason is required'));
      return;
    }
    // ANM-51: memilih supervisor opsional; server mencocokkan PIN ke approver sah (supervisorUserId hanya mempersempit).

    setSubmittingVoid(true);
    try {
      await api.post(`/pos/invoices/${invoiceToVoid.id}/void`, {
        supervisorPin: voidSupervisorPin.trim() || undefined,
        supervisorUserId: voidSupervisorUserId || undefined,
        reason: voidReason,
      });
      showNotification('success', (locale === 'id' ? `Faktur #${invoiceToVoid.invoiceNumber} berhasil dibatalkan (VOID). Stok telah dikembalikan.` : `Invoice #${invoiceToVoid.invoiceNumber} voided (VOID). Stock has been returned.`));
      setVoidModalOpen(false);
      setDetailModalOpen(false);
      setInvoiceToVoid(null);
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal membatalkan faktur' : 'Failed to cancel invoice'));
    } finally {
      setSubmittingVoid(false);
    }
  };

  const handleOpenPayModal = (inv: SalesInvoiceItem) => {
    if (inv.status === 'VOIDED') {
      showNotification('error', (locale === 'id' ? 'Faktur yang berstatus VOIDED tidak dapat dibayar.' : 'VOIDED invoices cannot be paid.'));
      return;
    }
    if (inv.outstandingAmount <= 0.001 || inv.status === 'PAID') {
      showNotification('error', `Faktur #${inv.invoiceNumber} sudah lunas.`);
      return;
    }
    setInvoiceToPay(inv);
    setPayAmount(inv.outstandingAmount);
    setPayPaymentMethodId(paymentMethods[0]?.id || '');
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayReferenceNumber('');
    setPayNotes('');
    setPayModalOpen(true);
  };

  const handlePayInvoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceToPay) return;
    const amountNum = Number(payAmount);
    if (amountNum <= 0) {
      showNotification('error', (locale === 'id' ? 'Nominal pembayaran harus lebih dari Rp 0' : 'Payment amount must be greater than Rp 0'));
      return;
    }
    if (!payPaymentMethodId) {
      showNotification('error', (locale === 'id' ? 'Pilih metode pembayaran' : 'Select a payment method'));
      return;
    }

    setSubmittingPay(true);
    try {
      const res: any = await api.post(`/pos/invoices/${invoiceToPay.id}/pay`, {
        amount: amountNum,
        paymentMethodId: payPaymentMethodId,
        referenceNumber: payReferenceNumber || undefined,
        paymentDate: payDate || undefined,
        notes: payNotes || undefined,
      });

      showNotification('success', res.message || (locale === 'id' ? `Pembayaran Faktur #${invoiceToPay.invoiceNumber} sebesar ${fmtCurrency(amountNum)} berhasil dicatat!` : `Invoice #${invoiceToPay.invoiceNumber} payment of ${fmtCurrency(amountNum)} recorded!`));
      setPayModalOpen(false);
      setInvoiceToPay(null);
      await loadData();
      if (selectedInvoice && selectedInvoice.id === invoiceToPay.id) {
        try {
          const updated = await api.get<SalesInvoiceItem>(`/pos/invoices/${selectedInvoice.id}`);
          if (updated) setSelectedInvoice(updated);
        } catch {}
      }
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memproses pembayaran faktur' : 'Failed to process invoice payment'));
    } finally {
      setSubmittingPay(false);
    }
  };

  const latestReqIdRef = useRef(0);

  const loadData = async () => {
    const reqId = ++latestReqIdRef.current;
    try {
      setLoading(true);
      const [invRes, custRes, outRes, pmRes, supRes] = await Promise.all([
        api.get<SalesInvoiceItem[]>('/pos/invoices').catch(() => []),
        api.get<CustomerItem[]>('/contacts/customers?limit=200').catch(() => []),
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<any[]>('/company/payment-methods').catch(() => []),
        api.get<any[]>('/company/supervisors').catch(() => []),
      ]);

      const invList = Array.isArray(invRes) ? invRes : (invRes as any)?.data || [];
      const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.data || [];
      const outList = Array.isArray(outRes) ? outRes : (outRes as any)?.data || [];
      const pmList = Array.isArray(pmRes) ? pmRes : (pmRes as any)?.data || [];
      const supList = Array.isArray(supRes) ? supRes : (supRes as any)?.data || [];

      if (reqId === latestReqIdRef.current) {
        setInvoices(invList);
        setCustomers(custList);
        setOutlets(outList);
        setPaymentMethods(pmList);
        setSupervisors(supList);
        if (pmList.length > 0 && !payPaymentMethodId) {
          setPayPaymentMethodId(pmList[0].id);
        }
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

  const getDueDateStatus = (dueDate?: string, isPaidOrVoid?: boolean) => {
    if (!dueDate || isPaidOrVoid) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const due = new Date(dueDate);
    due.setHours(0, 0, 0, 0);
    const diffTime = due.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        label: `Lewat ${Math.abs(diffDays)} Hari`,
        isOverdue: true,
        color: 'var(--color-danger)',
        bg: 'var(--color-danger-bg)',
        border: 'rgba(239, 68, 68, 0.3)',
        icon: '🚨',
      };
    }
    if (diffDays === 0) {
      return {
        label: (locale === 'id' ? 'Jatuh Tempo Hari Ini' : 'Due Today'),
        isDueToday: true,
        color: 'var(--color-warning)',
        bg: 'rgba(249, 115, 22, 0.12)',
        border: 'rgba(249, 115, 22, 0.35)',
        icon: '⚠️',
      };
    }
    if (diffDays <= 3) {
      return {
        label: `Sisa ${diffDays} Hari`,
        isUrgent: true,
        color: 'var(--color-warning-text)',
        bg: 'rgba(234, 179, 8, 0.12)',
        border: 'rgba(234, 179, 8, 0.35)',
        icon: '⏳',
      };
    }
    return {
      label: `Sisa ${diffDays} Hari`,
      color: 'var(--text-muted)',
      bg: 'var(--bg-canvas)',
      border: 'var(--border-subtle)',
      icon: '📅',
    };
  };

  const totalArOutstanding = invoices.reduce((s, o) => s + (o.status !== 'VOIDED' && o.status !== 'CANCELLED' ? Number(o.outstandingAmount || 0) : 0), 0);
  const totalUnpaidCount = invoices.filter((o) => o.status === 'UNPAID' || o.status === 'PARTIALLY_PAID').length;
  const totalPaidVolume = invoices.reduce((s, o) => s + (o.status !== 'VOIDED' && o.status !== 'CANCELLED' ? Number(o.paidAmount || 0) : 0), 0);

  const overdueInvoices = invoices.filter((o) => {
    if (o.status === 'PAID' || o.status === 'VOIDED' || o.status === 'CANCELLED' || (o.outstandingAmount || 0) <= 0.001) return false;
    return o.dueDate && new Date(o.dueDate) < new Date();
  });
  const overdueTotalAmount = overdueInvoices.reduce((s, o) => s + Number(o.outstandingAmount || 0), 0);

  const filteredInvoices = invoices.filter((o) => {
    if (statusFilter === 'OVERDUE') {
      if (o.status === 'PAID' || o.status === 'VOIDED' || o.status === 'CANCELLED' || (o.outstandingAmount || 0) <= 0.001) return false;
      if (!o.dueDate || new Date(o.dueDate) >= new Date()) return false;
    } else if (statusFilter !== 'ALL' && o.status !== statusFilter) {
      return false;
    }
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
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
            {locale === 'id' ? 'Terbitkan Faktur dari Order Pelanggan' : 'Create Invoice from Orders'}
          </button>
          <Link href="/sales/payments" className="btn btn-secondary">
            {t('sales.recordPayment')}
          </Link>
        </div>
      </div>

      {/* Due Date Overdue Alert Banner */}
      {overdueInvoices.length > 0 && (
        <div style={{
          background: 'var(--color-danger-bg)',
          border: '1px solid rgba(239, 68, 68, 0.25)',
          borderRadius: '8px',
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--color-danger)' }}>
            <div style={{ fontSize: '13px' }}>
              <strong>{locale === 'id' ? "Perhatian Piutang Jatuh Tempo:" : "Receivables Due Warning:"}</strong> Terdapat{' '}
              <strong>{overdueInvoices.length} Faktur Penjualan</strong> yang telah melewati tanggal jatuh tempo dengan total tagihan{' '}
              <strong>{fmtCurrency(overdueTotalAmount)}</strong>.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-xs btn-outline"
            style={{ borderColor: 'var(--color-danger)', color: 'var(--color-danger)', fontWeight: 600 }}
            onClick={() => setStatusFilter(statusFilter === 'OVERDUE' ? 'ALL' : 'OVERDUE')}
          >
            {statusFilter === 'OVERDUE' ? (locale === 'id' ? '✕ Tampilkan Semua' : '✕ Show All') : (locale === 'id' ? 'Lihat Faktur Lewat Tempo' : 'View Overdue Invoices')}
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <StatGrid>
        <StatCard
          label={t('sales.kpiOutstandingAr')}
          value={fmtCurrency(totalArOutstanding)}
          tone={totalArOutstanding > 0 ? 'warning' : 'neutral'}
          hint={t('sales.kpiOutstandingArDesc')}
        />
        <StatCard
          label={t('sales.kpiPendingInvoices')}
          value={`${totalUnpaidCount} ${locale === 'id' ? 'Faktur' : 'Invoices'}`}
          hint={t('sales.kpiPendingInvoicesDesc')}
        />
        <StatCard
          label={locale === 'id' ? 'Piutang Lewat Jatuh Tempo' : 'Overdue Receivables'}
          value={fmtCurrency(overdueInvoices.length > 0 ? overdueTotalAmount : 0)}
          tone={overdueInvoices.length > 0 ? 'danger' : 'neutral'}
          hint={locale === 'id' ? `${overdueInvoices.length} faktur melewati jatuh tempo` : `${overdueInvoices.length} invoices past due`}
        />
        <StatCard
          label={t('sales.kpiCollectedPayments')}
          value={fmtCurrency(totalPaidVolume)}
          hint={t('sales.kpiCollectedPaymentsDesc')}
        />
      </StatGrid>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="form-control"
            placeholder={locale === 'id' ? 'Cari no faktur, pelanggan, outlet...' : 'Search invoice no, customer, outlet...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: '320px' }}
          />

          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            {[
              { id: 'ALL', label: t('sales.allStatuses') },
              { id: 'UNPAID', label: locale === 'id' ? 'Belum Lunas' : 'Unpaid' },
              { id: 'PARTIALLY_PAID', label: locale === 'id' ? 'Sebagian' : 'Partial' },
              { id: 'PAID', label: locale === 'id' ? 'Lunas' : 'Paid' },
              { id: 'OVERDUE', label: `${locale === 'id' ? 'Lewat Tempo' : 'Overdue'} (${overdueInvoices.length})`, highlight: overdueInvoices.length > 0 },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                className={`btn btn-sm ${statusFilter === st.id ? 'btn-primary' : 'btn-ghost'}`}
                style={{
                  border: statusFilter === st.id ? 'none' : '1px solid var(--border-color)',
                  color: st.highlight && statusFilter !== st.id ? 'var(--color-danger)' : undefined,
                  fontWeight: st.highlight ? 700 : undefined,
                }}
                onClick={() => setStatusFilter(st.id)}
              >
                {st.label}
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
                <th>{t('sales.dueDate')} & Alert</th>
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
                paginatedInvoices.map((inv) => {
                  const isSettled = inv.status === 'PAID' || inv.status === 'CANCELLED' || inv.status === 'VOIDED' || (inv.outstandingAmount || 0) <= 0.001;
                  const dueInfo = getDueDateStatus(inv.dueDate, isSettled);

                  return (
                    <tr key={inv.id} style={{ opacity: inv.status === 'VOIDED' ? 0.6 : 1 }}>
                      <td>
                        <strong style={{ fontFamily: 'var(--font-mono)' }}>{inv.invoiceNumber}</strong>
                      </td>
                      <td>{fmtDate(inv.invoiceDate)}</td>
                      <td>
                        <div>{fmtDate(inv.dueDate)}</div>
                        {dueInfo && (
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '11px',
                              fontWeight: 600,
                              color: dueInfo.color,
                              backgroundColor: dueInfo.bg,
                              border: `1px solid ${dueInfo.border}`,
                              borderRadius: '4px',
                              padding: '1px 6px',
                              marginTop: '2px',
                            }}
                          >
                            <span>{dueInfo.label}</span>
                          </div>
                        )}
                      </td>
                      <td>
                        <strong>{inv.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong>
                        {inv.customer?.allowTop && (
                          <span className="badge badge-neutral" style={{ fontSize: '10px', marginLeft: '4px' }}>{locale === 'id' ? "TOP Aktif" : "TOP Active"}</span>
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
                              : inv.status === 'VOIDED'
                              ? 'badge-danger'
                              : 'badge-neutral'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                        <div>{fmtCurrency(inv.totalAmount)}</div>
                        {inv.notes && inv.notes.includes('[RETUR SEBAGIAN') && inv.status !== 'VOIDED' && (
                          <div style={{ fontSize: '10.5px', color: 'var(--color-danger)', fontWeight: 600 }}>
                            {inv.notes.match(/\[RETUR SEBAGIAN[^\]]+\]/)?.[0] || (locale === 'id' ? 'Ada Retur Sebagian' : 'Has Partial Return')}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: inv.status === 'VOIDED' ? 'var(--text-muted)' : (inv.outstandingAmount > 0 ? 'var(--color-warning)' : 'var(--color-success)') }}>
                        {inv.status === 'VOIDED' ? (
                          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Rp 0</span>
                        ) : (
                          fmtCurrency(inv.outstandingAmount)
                        )}
                      </td>
                    <td style={{ textAlign: 'center' }}>
                      <ActionMenu
                        size="sm"
                        align="right"
                        actions={[
                          {
                            label: (locale === 'id' ? 'Detail Faktur' : 'Invoice Details'),
                            icon: '🔍',
                            onClick: () => openDetail(inv.id),
                          },
                          {
                            label: (locale === 'id' ? 'Bayar Faktur (AR)' : 'Pay Invoice (AR)'),
                            icon: '💳',
                            onClick: () => handleOpenPayModal(inv),
                            hidden: inv.status === 'PAID' || inv.status === 'CANCELLED' || (inv.status as string) === 'VOIDED' || (inv.outstandingAmount || 0) <= 0.001,
                          },
                          {
                            label: (locale === 'id' ? 'Cetak Faktur' : 'Print Invoice'),
                            icon: '🖨️',
                            onClick: () => {
                              openDetail(inv.id);
                              setTimeout(() => window.print(), 500);
                            },
                          },
                          {
                            label: (locale === 'id' ? 'Batal Faktur (Void)' : 'Void Invoice'),
                            icon: '❌',
                            danger: true,
                            hidden: inv.status === 'CANCELLED' || (inv.status as string) === 'VOIDED',
                            onClick: () => handleOpenVoidModal(inv),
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
          totalItems={filteredInvoices.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel={locale === 'id' ? 'faktur' : 'invoices'}
        />
      </div>

      {/* Invoice Detail Modal */}
      <ModalPortal isOpen={detailModalOpen} onClose={() => setDetailModalOpen(false)}>
        <div className="card" style={{ maxWidth: '800px', width: '96vw', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)', margin: 'auto' }} onClick={(e) => e.stopPropagation()}>
          <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700 }}>Faktur Penjualan #{selectedInvoice?.invoiceNumber}</h2>
              {(() => {
                if (!selectedInvoice) return null;
                const allReturns = selectedInvoice.salesOrder?.returns || selectedInvoice.returns || [];
                const totalReturnedUnits = allReturns.reduce((sum: number, r: any) => sum + (r.lines ? r.lines.reduce((s: number, l: any) => s + (Number(l.quantity) || 0), 0) : 0), 0);
                const totalInvoiceQty = (selectedInvoice.lines || []).reduce((s, l) => s + (Number(l.quantity) || 0), 0);
                const isPartialReturn = totalReturnedUnits > 0 && totalReturnedUnits < totalInvoiceQty;

                if (selectedInvoice.status === 'PAID' && isPartialReturn) {
                  return (
                    <span className="badge badge-warning" style={{ background: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', border: '1px solid rgba(245, 158, 11, 0.3)', fontWeight: 600 }}>
                      {locale === 'id' ? "PARTIAL RETUR (LUNAS)" : "PARTIAL RETURN (PAID)"}
                    </span>
                  );
                }

                return (
                  <span className={`badge ${
                    selectedInvoice.status === 'PAID'
                      ? 'badge-success'
                      : selectedInvoice.status === 'VOIDED'
                      ? 'badge-danger'
                      : 'badge-warning'
                  }`}>
                    {selectedInvoice.status}
                  </span>
                );
              })()}
            </div>
            <button className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>✕</button>
          </div>

          {detailLoading ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>{locale === 'id' ? "Memuat detail faktur..." : "Loading invoice details..."}</div>
          ) : selectedInvoice && (() => {
            const allReturns = selectedInvoice.salesOrder?.returns || selectedInvoice.returns || [];
            const totalReturnedUnits = allReturns.reduce((sum: number, r: any) => sum + (r.lines ? r.lines.reduce((s: number, l: any) => s + (Number(l.quantity) || 0), 0) : 0), 0);
            const totalRefundFromPayments = (selectedInvoice.payments || [])
              .filter((p) => Number(p.amount) < 0 && p.status !== 'VOIDED')
              .reduce((s, p) => s + Math.abs(Number(p.amount)), 0);

            // Calculate refund with tax dynamically from returned line items if no negative payment record
            let dynamicRefundWithTax = 0;
            for (const ret of allReturns) {
              if (ret.lines) {
                for (const rl of ret.lines) {
                  const invLine = selectedInvoice.lines?.find((l) => (l.productId && l.productId === rl.productId) || (l.product?.id === rl.productId));
                  if (invLine && invLine.quantity > 0) {
                    const unitWithTax = (Number(invLine.subtotal || 0) + Number(invLine.taxAmount || 0)) / Number(invLine.quantity);
                    dynamicRefundWithTax += unitWithTax * Number(rl.quantity);
                  }
                }
              }
            }
            const effectiveRefundAmount = totalRefundFromPayments > 0 ? totalRefundFromPayments : dynamicRefundWithTax;
            const hasReturn = totalReturnedUnits > 0 || effectiveRefundAmount > 0;

            return (
            <>
            <div className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {selectedInvoice.status === 'VOIDED' && (
                <div style={{ background: 'var(--color-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px', padding: '12px 16px', fontSize: '13px', color: 'var(--color-danger)' }}>
                  <strong>{locale === 'id' ? "Faktur ini telah Dibatalkan (VOID):" : "This invoice has been Voided (VOID):"}</strong>
                  <div style={{ marginTop: '2px', fontSize: '12px', color: 'var(--text-main)' }}>
                    {selectedInvoice.notes || (locale === 'id' ? 'Faktur dan tagihan piutang telah dibatalkan. Stok barang telah dikembalikan.' : 'Invoice and receivable have been cancelled. Stock has been returned.')}
                  </div>
                </div>
              )}

              {hasReturn && selectedInvoice.status !== 'VOIDED' && (
                <div style={{ background: 'var(--color-warning-bg)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: '8px', padding: '12px 16px', fontSize: '13px', color: 'var(--color-warning-text)' }}>
                  <strong>{locale === 'id' ? "Catatan Retur Sebagian:" : "Partial Return Notes:"}</strong>
                  <div style={{ marginTop: '2px', fontSize: '12px', color: 'var(--text-main)' }}>
                    Terdapat retur barang sebanyak {totalReturnedUnits} unit senilai <strong>{fmtCurrency(effectiveRefundAmount)}</strong> (termasuk pajak).
                  </div>
                </div>
              )}

              {/* Order / Invoice Info */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', padding: '12px', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px' }}>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Pelanggan" : "Customer"}</div>
                  <strong>{selectedInvoice.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{selectedInvoice.customer?.phone || selectedInvoice.customer?.email}</div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Tanggal Faktur" : "Invoice Date"}</div>
                  <strong>{fmtDate(selectedInvoice.invoiceDate)}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Jatuh Tempo" : "Due Date"}</div>
                  <strong>{fmtDate(selectedInvoice.dueDate)}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Sisa Tagihan (Piutang)" : "Outstanding (Receivable)"}</div>
                  {selectedInvoice.status === 'VOIDED' ? (
                    <strong style={{ color: 'var(--color-danger)' }}>{locale === 'id' ? "Dibatalkan (Rp 0)" : "Voided (Rp 0)"}</strong>
                  ) : (
                    <strong style={{ color: selectedInvoice.outstandingAmount > 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                      {fmtCurrency(selectedInvoice.outstandingAmount)}
                    </strong>
                  )}
                </div>
              </div>

              {/* Financial Breakdown Summary Card */}
              {(() => {
                const lineInfoList = (selectedInvoice.lines || []).map((l) => getInvoiceLineReturnInfo(l, allReturns));
                const netSubtotalSum = lineInfoList.reduce((s, li) => s + li.netSubtotal, 0);
                const netTaxSum = lineInfoList.reduce((s, li) => s + li.netTax, 0);
                const netInvoiceTotal = Math.max(0, Number(selectedInvoice.totalAmount || 0) - effectiveRefundAmount);

                const paymentsToDisplay = [...(selectedInvoice.payments || [])];
                if (effectiveRefundAmount > 0 && !paymentsToDisplay.some((p) => Number(p.amount) < 0 && p.status !== 'VOIDED')) {
                  paymentsToDisplay.push({
                    id: `synthetic-refund-${selectedInvoice.id}`,
                    paymentNumber: allReturns[0]?.returnNumber ? `PAY-REF (#${allReturns[0].returnNumber})` : 'PAY-REF-CASHIER',
                    paymentDate: (allReturns[0] as any)?.returnDate || (allReturns[0] as any)?.createdAt || selectedInvoice.invoiceDate,
                    paymentMethod: { id: 'refund', name: (locale === 'id' ? 'Pengembalian Dana (Refund Kasir)' : 'Refund (Cashier Refund)'), type: 'CASH' },
                    cashier: (selectedInvoice.salesOrder as any)?.cashier || { displayName: (locale === 'id' ? 'Kasir POS' : 'POS Cashier') },
                    amount: -effectiveRefundAmount,
                    status: 'COMPLETED',
                    notes: `Pengembalian dana retur barang #${allReturns[0]?.returnNumber || ''} (termasuk pajak)`,
                  });
                }

                const netPaidAmount = paymentsToDisplay.reduce((s, p) => s + (p.status !== 'VOIDED' ? Number(p.amount || 0) : 0), 0);

                return (
                  <>
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                      gap: '12px',
                      padding: '16px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-canvas)',
                      border: '1px solid var(--border-color)',
                    }}>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Subtotal (Sebelum Pajak)" : "Subtotal (Before Tax)"}</div>
                        <strong style={{ fontSize: '14px', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(selectedInvoice.subtotal ?? selectedInvoice.totalAmount)}</strong>
                        {hasReturn && (
                          <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontWeight: 600 }}>Net: {fmtCurrency(netSubtotalSum)}</div>
                        )}
                      </div>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Total Diskon" : "Total Discount"}</div>
                        {hasReturn ? (
                          <div>
                            {(selectedInvoice.discountAmount || 0) > 0 && (
                              <div style={{ textDecoration: 'line-through', color: 'var(--text-muted)', fontSize: '12px' }}>
                                -{fmtCurrency(selectedInvoice.discountAmount || 0)}
                              </div>
                            )}
                            <span className="badge badge-neutral" style={{ fontSize: '11px', color: 'var(--color-danger)', fontWeight: 600 }}>
                              {locale === 'id' ? "Dibatalkan / Tidak Berlaku" : "Voided / Not Valid"}
                            </span>
                          </div>
                        ) : (
                          <div style={{ fontWeight: 700, fontSize: '14px', color: (selectedInvoice.discountAmount || 0) > 0 ? 'var(--color-danger)' : 'var(--text-main)', fontFamily: 'var(--font-mono)' }}>
                            {(selectedInvoice.discountAmount || 0) > 0 ? `-${fmtCurrency(selectedInvoice.discountAmount || 0)}` : '-'}
                          </div>
                        )}
                      </div>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Pajak (PPN)" : "Tax (VAT)"}</div>
                        <div style={{ fontWeight: 700, fontSize: '14px', color: (selectedInvoice.taxAmount || 0) > 0 ? 'var(--brand-ocean)' : 'var(--text-main)', fontFamily: 'var(--font-mono)' }}>
                          {(selectedInvoice.taxAmount || 0) > 0 ? `+${fmtCurrency(selectedInvoice.taxAmount || 0)}` : '-'}
                        </div>
                        {hasReturn && (
                          <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontWeight: 600 }}>Net: +{fmtCurrency(netTaxSum)}</div>
                        )}
                      </div>
                      <div style={{ borderLeft: '2px solid var(--brand-ocean)', paddingLeft: '12px' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Grand Total (Inc. Pajak)" : "Grand Total (Incl. Tax)"}</div>
                        <strong style={{ fontSize: '15px', color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(selectedInvoice.totalAmount)}</strong>
                        {hasReturn && (
                          <div>
                            <div style={{ fontSize: '12px', color: 'var(--brand-ocean)', fontWeight: 700 }}>Net: {fmtCurrency(netInvoiceTotal)}</div>
                            <div style={{ fontSize: '10.5px', color: 'var(--color-danger)', fontWeight: 600 }}>(-{fmtCurrency(effectiveRefundAmount)} Retur)</div>
                          </div>
                        )}
                      </div>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total Terbayar Bersih</div>
                        <strong style={{ fontSize: '14px', color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(netPaidAmount)}</strong>
                        {hasReturn && (
                          <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>Semula: {fmtCurrency(selectedInvoice.paidAmount)} (Refund: -{fmtCurrency(effectiveRefundAmount)})</div>
                        )}
                      </div>
                    </div>

                    {/* Line Items */}
                    <div>
                      <h4 style={{ fontSize: '14px', marginBottom: '8px' }}>{locale === 'id' ? "Rincian Barang" : "Item Details"}</h4>
                      <div className="table-responsive" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
                        <table className="table" style={{ margin: 0, fontSize: '13px' }}>
                          <thead>
                            <tr>
                              <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty' : 'Qty'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan (Ekskl. Pajak)' : 'Unit Price (Excl. Tax)'}</th>
                              <th style={{ textAlign: 'right', color: 'var(--brand-ocean)' }}>{locale === 'id' ? 'Harga Satuan (Inc. Pajak)' : 'Unit Price (Inc. Tax)'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Diskon Promo' : 'Discount'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Pajak (PPN)' : 'Tax'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal Net (Inc. Pajak)' : 'Net Subtotal (Inc. Tax)'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedInvoice.lines?.map((l) => {
                              const { returnedQty, netQty, unitGross, unitPriceIncTax, lineDisc, netTax, originalTotalIncTax, netTotalIncTax } = getInvoiceLineReturnInfo(l, allReturns);
                              return (
                                <tr key={l.id}>
                                  <td>
                                    <strong>{l.product?.name}</strong>
                                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SKU: {l.product?.sku}</div>
                                  </td>
                                  <td style={{ textAlign: 'right' }}>
                                    <div style={{ fontWeight: 600 }}>{Number(l.quantity).toLocaleString()} {l.uom?.name || l.product?.baseUom?.code || ''}</div>
                                    {returnedQty > 0 && (
                                      <div style={{ fontSize: '11px', color: 'var(--color-danger)', fontWeight: 600 }}>
                                        -{returnedQty} Retur (Sisa: {netQty})
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(unitGross)}</td>
                                  <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', color: 'var(--brand-ocean)', fontWeight: 600 }}>
                                    {fmtCurrency(unitPriceIncTax)}
                                  </td>
                                  <td style={{ textAlign: 'right', color: 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
                                    {hasReturn ? (
                                      lineDisc > 0 ? (
                                        <div>
                                          <div style={{ textDecoration: 'line-through', color: 'var(--text-muted)', fontSize: '11px' }}>
                                            -{fmtCurrency(lineDisc)}
                                          </div>
                                          <div style={{ color: 'var(--color-danger)', fontSize: '11px', fontWeight: 600 }}>
                                            {locale === 'id' ? "Batal (Rp 0)" : "Voided (Rp 0)"}
                                          </div>
                                        </div>
                                      ) : '-'
                                    ) : (
                                      lineDisc > 0 ? `-${fmtCurrency(lineDisc)}` : '-'
                                    )}
                                  </td>
                                  <td style={{ textAlign: 'right', color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>
                                    {returnedQty > 0 ? (
                                      <div>
                                        <div style={{ textDecoration: 'line-through', color: 'var(--text-muted)', fontSize: '11px' }}>
                                          +{fmtCurrency(l.taxAmount || 0)}
                                        </div>
                                        <div style={{ color: 'var(--brand-ocean)', fontWeight: 600 }}>
                                          +{fmtCurrency(netTax)}
                                        </div>
                                      </div>
                                    ) : (
                                      l.taxAmount ? `+${fmtCurrency(l.taxAmount)}` : '-'
                                    )}
                                  </td>
                                  <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                                    {returnedQty > 0 ? (
                                      <div>
                                        <div style={{ textDecoration: 'line-through', color: 'var(--text-muted)', fontSize: '11px' }}>
                                          {fmtCurrency(originalTotalIncTax)}
                                        </div>
                                        <div style={{ color: 'var(--brand-ocean)', fontWeight: 700 }}>
                                          {fmtCurrency(netTotalIncTax)}
                                        </div>
                                      </div>
                                    ) : (
                                      fmtCurrency(originalTotalIncTax)
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Payments */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <h4 style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>
                          {locale === 'id' ? 'Riwayat Pembayaran Faktur' : 'Invoice Payment History'}
                        </h4>
                        <span className="badge badge-success" style={{ fontWeight: 700, fontSize: '13px' }}>
                          {effectiveRefundAmount > 0
                            ? `Total Terbayar Bersih: ${fmtCurrency(netPaidAmount)}`
                            : `Total Terbayar: ${fmtCurrency(netPaidAmount)}`}
                        </span>
                      </div>
                      {paymentsToDisplay.length > 0 ? (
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
                              {paymentsToDisplay.map((p) => {
                                const isVoided = p.status === 'VOIDED';
                                const isRefund = Number(p.amount) < 0;
                                const isSynthetic = p.id.startsWith('synthetic-');
                                return (
                                  <tr key={p.id} style={{ opacity: isVoided ? 0.6 : 1, background: isRefund ? 'var(--color-danger-bg)' : undefined }}>
                                    <td>
                                      <strong style={{ fontFamily: 'var(--font-mono)' }}>{p.paymentNumber}</strong>
                                      {p.referenceNumber && (
                                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Ref: {p.referenceNumber}</div>
                                      )}
                                    </td>
                                    <td>{fmtDate(p.paymentDate)}</td>
                                    <td>
                                      {isRefund ? (
                                        <span className="badge badge-warning" style={{ background: 'var(--color-danger-bg)', color: 'var(--color-danger)', fontWeight: 600 }}>
                                          {locale === 'id' ? "Pengembalian Dana (Refund Kasir)" : "Refund (Cashier Refund)"}
                                        </span>
                                      ) : (
                                        <span className="badge badge-info" style={{ fontWeight: 600 }}>
                                          {p.paymentMethod?.name || 'Cash'}
                                        </span>
                                      )}
                                    </td>
                                    <td style={{ fontSize: '12px' }}>
                                      {p.cashier?.displayName || selectedInvoice.salesOrder?.cashier?.displayName || '-'}
                                    </td>
                                    <td
                                      style={{
                                        textAlign: 'right',
                                        fontWeight: 700,
                                        color: isVoided ? 'var(--text-muted)' : (isRefund ? 'var(--color-danger)' : 'var(--color-success)'),
                                        textDecoration: isVoided ? 'line-through' : 'none',
                                      }}
                                    >
                                      {fmtCurrency(p.amount)}
                                    </td>
                                    <td>
                                      {isVoided ? (
                                        <span className="badge badge-danger">VOIDED</span>
                                      ) : isRefund ? (
                                        <span className="badge badge-warning" style={{ color: 'var(--color-danger)', borderColor: 'rgba(239, 68, 68, 0.3)' }}>REFUND</span>
                                      ) : (
                                        <span className="badge badge-success">COMPLETED</span>
                                      )}
                                    </td>
                                    <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                                      {p.notes || '-'}
                                    </td>
                                    <td style={{ textAlign: 'center' }}>
                                      {!isVoided && !isRefund && !isSynthetic ? (
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-sm"
                                          style={{ color: 'var(--color-danger)', fontSize: '12px', padding: '2px 8px' }}
                                          title={locale === 'id' ? "Batal Bayar (Void Payment)" : "Void Payment"}
                                          onClick={() => handleOpenVoidPaymentModal(p)}
                                        >
                                          {locale === 'id' ? 'Batal Bayar' : 'Void'}
                                        </button>
                                      ) : (
                                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>-</span>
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
                  </>
                );
              })()}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                  {locale === 'id' ? "Cetak Faktur (Invoice)" : "Print Invoice"}
                </button>
                {selectedInvoice.outstandingAmount > 0.001 && selectedInvoice.status !== 'PAID' && selectedInvoice.status !== 'VOIDED' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setDetailModalOpen(false);
                      handleOpenPayModal(selectedInvoice);
                    }}
                  >
                    Bayar Faktur ({fmtCurrency(selectedInvoice.outstandingAmount)})
                  </button>
                )}
                <button type="button" className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>
                  {locale === 'id' ? "Tutup" : "Close"}
                </button>
              </div>
            </div>

            {/* DEDICATED OFFICIAL A4 CORPORATE SALES INVOICE (PRINT ONLY) */}
            <div className="printable-a4 print-only" style={{ display: 'none' }}>
              {/* Kop Surat Perusahaan */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2.5px solid #0f172a', paddingBottom: '12px', marginBottom: '14px' }}>
                <div>
                  {activeOutlet?.logoUrl && (
                    <img src={activeOutlet.logoUrl} alt="Logo" style={{ maxHeight: '45px', marginBottom: '4px', objectFit: 'contain' }} />
                  )}
                  <h2 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 2px', textTransform: 'uppercase' }}>
                    {activeOutlet?.name || 'RjPOS ENTERPRISE'}
                  </h2>
                  <p style={{ margin: 0, fontSize: '9pt', color: 'var(--text-muted)', lineHeight: 1.3 }}>
                    {activeOutlet?.address || 'Alamat Kantor / Outlet Utama'}
                  </p>
                  <p style={{ margin: 0, fontSize: '8.5pt', color: 'var(--text-muted)' }}>
                    Telp: {activeOutlet?.phone || '-'} | Email: {activeOutlet?.email || '-'}
                  </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '1px' }}>
                    {locale === 'id' ? 'FAKTUR PENJUALAN' : 'SALES INVOICE'}
                  </div>
                  <div style={{ fontSize: '10.5pt', fontWeight: 700, fontFamily: 'monospace', marginTop: '2px' }}>
                    #{selectedInvoice.invoiceNumber}
                  </div>
                  <div style={{ fontSize: '8.5pt', color: 'var(--text-muted)', marginTop: '3px' }}>
                    Status: <b style={{ textTransform: 'uppercase' }}>{selectedInvoice.status}</b>
                  </div>
                </div>
              </div>

              {/* Grid Metadata Invoice & Customer */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px', fontSize: '9pt' }}>
                <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '10px' }}>
                  <div style={{ fontSize: '8pt', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700, marginBottom: '4px' }}>
                    {locale === 'id' ? 'Tagihan Kepada (Pelanggan):' : 'Billed To (Customer):'}
                  </div>
                  <div style={{ fontSize: '11pt', fontWeight: 700 }}>{selectedInvoice.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</div>
                  <div style={{ fontSize: '8.5pt', color: 'var(--text-muted)', marginTop: '2px' }}>{selectedInvoice.customer?.address || 'Alamat tidak tercantum'}</div>
                  <div style={{ fontSize: '8.5pt', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Telp: {selectedInvoice.customer?.phone || '-'} | Email: {selectedInvoice.customer?.email || '-'}
                  </div>
                  {selectedInvoice.customer?.taxId && (
                    <div style={{ fontSize: '8.5pt', color: 'var(--text-main)', marginTop: '2px' }}>NPWP: {selectedInvoice.customer.taxId}</div>
                  )}
                </div>

                <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '10px' }}>
                  <div style={{ fontSize: '8pt', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700, marginBottom: '4px' }}>
                    {locale === 'id' ? 'Rincian Transaksi:' : 'Transaction Details:'}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '3px', fontSize: '8.5pt' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Tanggal Faktur:' : 'Invoice Date:'}</span>
                    <strong>{fmtDate(selectedInvoice.invoiceDate)}</strong>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Jatuh Tempo:' : 'Due Date:'}</span>
                    <strong>{fmtDate(selectedInvoice.dueDate)}</strong>
                    <span style={{ color: 'var(--text-muted)' }}>No. Sales Order:</span>
                    <span>{selectedInvoice.salesOrder?.orderNumber || '-'}</span>
                    <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? 'Syarat Bayar:' : 'Payment Terms:'}</span>
                    <span>{selectedInvoice.paymentTerms || 'Cash on Delivery (COD)'}</span>
                  </div>
                </div>
              </div>

              {/* Tabel Produk A4 */}
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '14px', fontSize: '8.5pt' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-card-subtle)', borderTop: '1px solid #0f172a', borderBottom: '1px solid #0f172a' }}>
                    <th style={{ padding: '6px 8px', textAlign: 'center', width: '30px' }}>No</th>
                    <th style={{ padding: '6px 8px', textAlign: 'left' }}>{locale === 'id' ? 'Deskripsi Barang / SKU' : 'Item Description / SKU'}</th>
                    <th style={{ padding: '6px 8px', textAlign: 'center', width: '60px' }}>Qty</th>
                    <th style={{ padding: '6px 8px', textAlign: 'center', width: '50px' }}>{locale === 'id' ? 'Satuan' : 'Unit'}</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right', width: '90px' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right', width: '70px' }}>{locale === 'id' ? 'Diskon' : 'Discount'}</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right', width: '70px' }}>{locale === 'id' ? 'PPN' : 'VAT'}</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right', width: '100px' }}>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedInvoice.lines?.map((l, idx) => (
                    <tr key={l.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '6px 8px', textAlign: 'center' }}>{idx + 1}</td>
                      <td style={{ padding: '6px 8px' }}>
                        <div style={{ fontWeight: 700 }}>{l.product?.name}</div>
                        <div style={{ fontSize: '7.5pt', color: 'var(--text-muted)' }}>SKU: {l.product?.sku}</div>
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 600 }}>{Number(l.quantity).toLocaleString()}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'center' }}>{l.uom?.name || l.uom?.code || l.product?.baseUom?.code || l.product?.baseUom?.name || 'Unit'}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right' }}>{fmtCurrency(l.unitPrice)}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', color: 'var(--color-danger-text)' }}>
                        {Number(l.discountAmount || 0) > 0 ? `-${fmtCurrency(Number(l.discountAmount || 0))}` : '-'}
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'right' }}>
                        {Number(l.taxAmount || 0) > 0 ? fmtCurrency(Number(l.taxAmount || 0)) : '-'}
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>
                        {fmtCurrency(Number(l.subtotal || 0) + Number(l.taxAmount || 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Financial Summary & Bank Information */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '16px', marginBottom: '20px' }}>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: '4px', padding: '10px', fontSize: '8.5pt' }}>
                  <div style={{ fontWeight: 700, marginBottom: '4px' }}>{locale === 'id' ? 'Instruksi Pembayaran Transfer Bank:' : 'Bank Transfer Information:'}</div>
                  <div style={{ lineHeight: 1.4 }}>
                    <div>Bank: <b>BCA / Mandiri / BNI</b></div>
                    <div>No. Rekening: <b>123-456-7890</b></div>
                    <div>{locale === 'id' ? "Atas Nama:" : "Billed To:"} <b>{activeOutlet?.name || 'RjPOS Enterprise'}</b></div>
                    <div style={{ marginTop: '4px', fontSize: '8pt', color: 'var(--text-muted)' }}>
                      {locale === 'id'
                        ? 'Harap cantumkan nomor faktur pada berita transfer dan kirimkan bukti bayar.'
                        : 'Please specify the invoice number on the transfer remarks.'}
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: '9pt', lineHeight: 1.5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                    <span>Subtotal:</span>
                    <span>{fmtCurrency(selectedInvoice.subtotal ?? selectedInvoice.totalAmount)}</span>
                  </div>
                  {Number(selectedInvoice.discountAmount || 0) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', color: 'var(--color-danger-text)' }}>
                      <span>{locale === 'id' ? "Total Diskon:" : "Total Discount:"}</span>
                      <span>-{fmtCurrency(selectedInvoice.discountAmount)}</span>
                    </div>
                  )}
                  {Number(selectedInvoice.taxAmount || 0) > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                      <span>{locale === 'id' ? "PPN / Pajak:" : "VAT / Tax:"}</span>
                      <span>+{fmtCurrency(selectedInvoice.taxAmount)}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px solid #0f172a', paddingTop: '4px', fontWeight: 700, fontSize: '11pt', marginTop: '4px' }}>
                    <span>{locale === 'id' ? "TOTAL TAGIHAN:" : "TOTAL BILLED:"}</span>
                    <span>{fmtCurrency(selectedInvoice.totalAmount)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', color: '#15803d', fontWeight: 600 }}>
                    <span>Total Terbayar:</span>
                    <span>{fmtCurrency(selectedInvoice.paidAmount || 0)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #cbd5e1', paddingTop: '4px', fontWeight: 700, color: selectedInvoice.outstandingAmount > 0.01 ? 'var(--color-danger-text)' : '#15803d' }}>
                    <span>{locale === 'id' ? "SISA PIUTANG:" : "OUTSTANDING RECEIVABLE:"}</span>
                    <span>{fmtCurrency(selectedInvoice.outstandingAmount || 0)}</span>
                  </div>
                </div>
              </div>

              {/* 3 Signature Blocks */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', textAlign: 'center', marginTop: '24px', fontSize: '8.5pt' }}>
                <div>
                  <div>{locale === 'id' ? "Dibuat Oleh," : "Prepared By,"}</div>
                  <div style={{ height: '55px' }} />
                  <div style={{ borderTop: '1px solid #000', margin: '0 16px', paddingTop: '2px', fontWeight: 700 }}>
                    ( Admin Penjualan )
                  </div>
                </div>
                <div>
                  <div>{locale === 'id' ? "Diserahkan Oleh," : "Delivered By,"}</div>
                  <div style={{ height: '55px' }} />
                  <div style={{ borderTop: '1px solid #000', margin: '0 16px', paddingTop: '2px', fontWeight: 700 }}>
                    ( Bagian Gudang / Ekspedisi )
                  </div>
                </div>
                <div>
                  <div>{locale === 'id' ? "Diterima Oleh," : "Received By,"}</div>
                  <div style={{ height: '55px' }} />
                  <div style={{ borderTop: '1px solid #000', margin: '0 16px', paddingTop: '2px', fontWeight: 700 }}>
                    ( {selectedInvoice.customer?.name || 'Pelanggan'} )
                  </div>
                </div>
              </div>
            </div>
            </>
            );
          })()}
        </div>
      </ModalPortal>

      {/* Modal Terbitkan Faktur dari Order Pelanggan (Consolidated Invoice) */}
      <ModalPortal isOpen={consolidateModalOpen} onClose={() => setConsolidateModalOpen(false)}>
        <div className="card modal-card-lg" style={{ maxWidth: '850px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                {locale === 'id' ? "Terbitkan Faktur dari Order Pelanggan (Consolidated Invoice)" : "Issue Invoice from Customer Orders (Consolidated Invoice)"}
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Gabungkan beberapa Pesanan Penjualan (Sales Order TOP) dari pelanggan yang sama ke dalam 1 Faktur Penjualan." : "Combine multiple Sales Orders (TOP) from the same customer into 1 Sales Invoice."}
              </p>
            </div>
            <button className="btn btn-ghost" onClick={() => setConsolidateModalOpen(false)}>✕</button>
          </div>

          <form onSubmit={handleCreateConsolidatedInvoice} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                {(locale === 'id' ? "Pilih Pelanggan TOP" : "Select TOP Customer")} <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <SearchableSelect
                options={customers
                  .filter((c) => c.allowTop)
                  .map((c) => {
                    const isBlocked = c.status === 'BLOCKED';
                    return {
                      value: c.id,
                      label: `${isBlocked ? '[DIBLOKIR] ' : ''}${c.name}`,
                      subLabel: isBlocked
                        ? 'AKUN DIBLOKIR / DITANGGUHKAN'
                        : `${c.phone ? `${c.phone}` : ''} • ✓ TOP Aktif${c.paymentTerm ? ` • ${c.paymentTerm.name}` : ''}`,
                      badge: isBlocked ? 'BLOCKED' : undefined,
                      badgeColor: isBlocked ? 'var(--color-danger)' : undefined,
                      disabled: isBlocked,
                    };
                  })}
                value={consolidateCustomerId}
                onChange={(val) => {
                  const cust = customers.find((c) => c.id === val);
                  if (cust?.status === 'BLOCKED') {
                    showNotification('error', (locale === 'id' ? `Pelanggan "${cust.name}" sedang DIBLOKIR (BLOCKED). Penerbitan faktur tidak diizinkan.` : `Customer "${cust.name}" is BLOCKED. Invoice issuance is not allowed.`));
                    return;
                  }
                  setConsolidateCustomerId(val);
                  loadUninvoicedOrdersForCustomer(val);
                  if (cust?.paymentTerm?.name) {
                    if (cust.paymentTerm.dueDays === 7) setConsolidateTerms('NET_7');
                    else if (cust.paymentTerm.dueDays === 14) setConsolidateTerms('NET_14');
                    else if (cust.paymentTerm.dueDays === 30) setConsolidateTerms('NET_30');
                    else if (cust.paymentTerm.dueDays === 60) setConsolidateTerms('NET_60');
                  }
                }}
                placeholder={locale === 'id' ? "-- Cari dan Pilih Pelanggan TOP --" : "-- Search and Select TOP Customer --"}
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
                      {selectedOrderIds.length === uninvoicedOrders.length ? (locale === 'id' ? 'Batal Pilih Semua' : 'Deselect All') : (locale === 'id' ? 'Pilih Semua' : 'Select All')}
                    </button>
                  )}
                </div>

                {loadingOrders ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Memuat daftar pesanan pelanggan..." : "Loading customer orders..."}
                  </div>
                ) : uninvoicedOrders.length === 0 ? (
                  <div style={{ padding: '24px', textAlign: 'center', background: 'var(--bg-canvas)', borderRadius: '8px', border: '1px dashed var(--border-subtle)', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Tidak ada pesanan penjualan aktif yang belum difakturkan untuk pelanggan ini." : "No active un-invoiced sales orders for this customer."}
                  </div>
                ) : (
                  <div style={{ border: '1px solid var(--border-subtle)', borderRadius: '8px', overflow: 'hidden' }}>
                    <table className="data-table" style={{ margin: 0 }}>
                      <thead>
                        <tr>
                          <th style={{ width: '40px', textAlign: 'center' }}>{locale === 'id' ? 'Pilih' : 'Select'}</th>
                          <th>{locale === 'id' ? 'No. Pesanan (SO)' : 'Order No. (SO)'}</th>
                          <th>{locale === 'id' ? 'Tanggal Pesanan' : 'Order Date'}</th>
                          <th>{locale === 'id' ? 'Rincian Item' : 'Item Details'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Pesanan' : 'Total Order'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {uninvoicedOrders.map((ord) => {
                          const isChecked = selectedOrderIds.includes(ord.id);
                          const netTotal = getOrderNetTotal(ord);
                          const hasReturn = ord.returns && ord.returns.length > 0;
                          return (
                            <tr
                              key={ord.id}
                              style={{ background: isChecked ? 'var(--color-info-bg)' : 'transparent', cursor: 'pointer' }}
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
                                {ord.lines?.map((l: any, idx: number) => {
                                  const { returnedQty, netQty } = getLineNetQty(l, ord.returns);
                                  return (
                                    <span key={idx} style={{ marginRight: '8px', display: 'inline-block' }}>
                                      {l.product?.name || 'Item'} (
                                      <strong>{netQty}</strong> {l.uom?.name || l.uom?.code || l.product?.baseUom?.code || l.product?.baseUom?.name || 'unit'}
                                      {returnedQty > 0 && (
                                        <span style={{ color: 'var(--color-danger)', fontSize: '11px', marginLeft: '4px', fontWeight: 600 }}>
                                          [Retur: {returnedQty}]
                                        </span>
                                      )}
                                      ){idx < ord.lines.length - 1 ? ',' : ''}
                                    </span>
                                  );
                                })}
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                                <div>{fmtCurrency(netTotal)}</div>
                                {hasReturn && netTotal !== Number(ord.totalAmount) && (
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textDecoration: 'line-through', fontWeight: 400 }}>
                                    Semula: {fmtCurrency(ord.totalAmount)}
                                  </div>
                                )}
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
                      {locale === 'id' ? "Syarat Pembayaran (TOP)" : "Payment Terms (TOP)"}
                    </label>
                    <select
                      className="form-control"
                      value={consolidateTerms}
                      onChange={(e) => setConsolidateTerms(e.target.value)}
                    >
                      <option value="NET_7">{locale === 'id' ? "NET 7 (Tempo 7 Hari)" : "NET 7 (7-Day Terms)"}</option>
                      <option value="NET_14">{locale === 'id' ? "NET 14 (Tempo 14 Hari)" : "NET 14 (14-Day Terms)"}</option>
                      <option value="NET_30">{locale === 'id' ? "NET 30 (Tempo 30 Hari)" : "NET 30 (30-Day Terms)"}</option>
                      <option value="NET_60">{locale === 'id' ? "NET 60 (Tempo 60 Hari)" : "NET 60 (60-Day Terms)"}</option>
                      <option value="MONTHLY_RECAP">{locale === 'id' ? "Rekap Bulanan (Akhir Bulan)" : "Monthly Recap (Month End)"}</option>
                      <option value="COD">Cash On Delivery (COD)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                      {locale === 'id' ? "Tanggal Jatuh Tempo (Kustom)" : "Due Date (Custom)"}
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
                    {locale === 'id' ? "Catatan Faktur Gabungan" : "Consolidated Invoice Notes"}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder={locale === 'id' ? "Contoh: Rekap tagihan minggu ke-1, referensi PO vendor..." : "Example: Week 1 billing recap, vendor PO reference..."}
                    value={consolidateNotes}
                    onChange={(e) => setConsolidateNotes(e.target.value)}
                  />
                </div>

                {/* Total Summary */}
                <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: '8px', border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Jumlah Pesanan Terpilih" : "Selected Orders"}</div>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--brand-ocean)' }}>{selectedOrderIds.length} Pesanan (Sales Orders)</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Total Nilai Faktur Gabungan" : "Total Consolidated Invoice Value"}</div>
                    <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>
                      {fmtCurrency(
                        uninvoicedOrders
                          .filter((o) => selectedOrderIds.includes(o.id))
                          .reduce((sum, o) => sum + getOrderNetTotal(o), 0)
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setConsolidateModalOpen(false)}>
                {locale === 'id' ? "Batal" : "Cancel"}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submittingConsolidate || selectedOrderIds.length === 0}
              >
                {submittingConsolidate ? (locale === 'id' ? "Menerbitkan..." : "Issuing...") : (locale === 'id' ? `Terbitkan Faktur Gabungan (${selectedOrderIds.length} Order)` : `Issue Consolidated Invoice (${selectedOrderIds.length} Orders)`)}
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
              {locale === 'id' ? "Otorisasi Batal Faktur (Void Invoice)" : "Void Invoice Authorization"}
            </h3>
            <button className="btn btn-ghost" onClick={() => setVoidModalOpen(false)}>✕</button>
          </div>

          {invoiceToVoid && (
            <form onSubmit={handleVoidInvoiceSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: 'var(--color-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px', padding: '12px', fontSize: '13px' }}>
                <div style={{ fontWeight: 700, color: 'var(--color-danger)', marginBottom: '4px' }}>
                  Faktur #{invoiceToVoid.invoiceNumber}
                </div>
                <div>{locale === 'id' ? "Pelanggan:" : "Customer:"} <strong>{invoiceToVoid.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong></div>
                <div>{locale === 'id' ? "Total Faktur:" : "Invoice Total:"} <strong>{fmtCurrency(invoiceToVoid.totalAmount)}</strong></div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
                  {locale === 'id' ? "Pembatalan faktur akan membatalkan tagihan piutang dan mengembalikan stok barang ke gudang." : "Voiding the invoice cancels the receivable and returns the goods to the warehouse."}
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
                  placeholder={locale === 'id' ? "Contoh: Kesalahan pesanan, pelanggan membatalkan pesanan, dsb." : "Example: Order error, customer cancelled the order, etc."}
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
                  {submittingVoid ? 'Memproses...' : (locale === 'id' ? 'Konfirmasi Batal Faktur (VOID)' : 'Confirm Void Invoice')}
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
              {locale === 'id' ? "Otorisasi Batal Bayar (Void Payment)" : "Void Payment Authorization"}
            </h3>
            <button className="btn btn-ghost" onClick={() => setVoidPaymentModalOpen(false)}>✕</button>
          </div>

          {paymentToVoid && (
            <form onSubmit={handleVoidPaymentSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: 'var(--color-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '8px', padding: '12px', fontSize: '13px' }}>
                <div style={{ fontWeight: 700, color: 'var(--color-danger)', marginBottom: '4px' }}>
                  Bukti Pembayaran #{paymentToVoid.paymentNumber}
                </div>
                <div>{locale === 'id' ? "Faktur:" : "Invoice:"} <strong>{selectedInvoice?.invoiceNumber}</strong></div>
                <div>Nominal: <strong>{fmtCurrency(paymentToVoid.amount)}</strong> ({paymentToVoid.paymentMethod?.name || 'Cash'})</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
                  {locale === 'id' ? "Pembatalan pembayaran akan memulihkan sisa tagihan piutang faktur ini." : "Voiding the payment restores this invoice's outstanding receivable."}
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
                  placeholder={locale === 'id' ? "Contoh: Kesalahan input nominal, transfer gagal / ditolak, dsb." : "Example: Amount input error, failed / rejected transfer, etc."}
                  value={voidPaymentReason}
                  onChange={(e) => setVoidPaymentReason(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Pilih Supervisor / Otorisator <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{locale === 'id' ? '(jika PIN diisi)' : '(when a PIN is entered)'}</span>
                </label>
                <select
                  className="form-control"
                  value={voidPaymentSupervisorUserId}
                  onChange={(e) => setVoidPaymentSupervisorUserId(e.target.value)}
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
                  value={voidPaymentSupervisorPin}
                  onChange={(e) => setVoidPaymentSupervisorPin(e.target.value)}
                  maxLength={10}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setVoidPaymentModalOpen(false)}>
                  {locale === 'id' ? "Batal" : "Cancel"}
                </button>
                <button type="submit" className="btn btn-danger" disabled={submittingVoidPayment}>
                  {submittingVoidPayment ? 'Memproses...' : (locale === 'id' ? 'Konfirmasi Batal Bayar (VOID)' : 'Confirm Void Payment')}
                </button>
              </div>
            </form>
          )}
        </div>
      </ModalPortal>

      {/* Modal Bayar Faktur Penjualan (Pay Sales Invoice Modal) */}
      <ModalPortal isOpen={payModalOpen} onClose={() => setPayModalOpen(false)}>
        <div className="card modal-card" style={{ maxWidth: '520px', width: '100%', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                {locale === 'id' ? "Bayar Faktur Penjualan" : "Pay Sales Invoice"}
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                Catat penerimaan pembayaran piutang untuk Faktur #{invoiceToPay?.invoiceNumber}
              </p>
            </div>
            <button className="btn btn-ghost" onClick={() => setPayModalOpen(false)}>✕</button>
          </div>

          {invoiceToPay && (
            <form onSubmit={handlePayInvoiceSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '12px', fontSize: '13px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span>{locale === 'id' ? "Pelanggan:" : "Customer:"}</span>
                  <strong>{invoiceToPay.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span>{locale === 'id' ? "Total Faktur:" : "Invoice Total:"}</span>
                  <span>{fmtCurrency(invoiceToPay.totalAmount)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span>{locale === 'id' ? "Sudah Dibayar:" : "Already Paid:"}</span>
                  <span style={{ color: 'var(--color-success)' }}>{fmtCurrency(invoiceToPay.paidAmount)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--border-color)', paddingTop: '6px', marginTop: '6px', fontWeight: 700 }}>
                  <span>{locale === 'id' ? "Sisa Tagihan:" : "Outstanding:"}</span>
                  <span style={{ color: 'var(--color-warning)', fontSize: '15px' }}>{fmtCurrency(invoiceToPay.outstandingAmount)}</span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    Nominal Bayar (Rp) <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    required
                    min={1}
                    max={invoiceToPay.outstandingAmount}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value === '' ? '' : Number(e.target.value))}
                  />
                  <div style={{ display: 'flex', gap: '4px', marginTop: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ fontSize: '11px', padding: '2px 6px' }}
                      onClick={() => setPayAmount(invoiceToPay.outstandingAmount)}
                    >
                      Bayar Lunas ({fmtCurrency(invoiceToPay.outstandingAmount)})
                    </button>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    {locale === 'id' ? 'Metode Pembayaran' : 'Payment Method'} <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <select
                    className="form-control"
                    value={payPaymentMethodId}
                    onChange={(e) => setPayPaymentMethodId(e.target.value)}
                    required
                  >
                    {paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>{pm.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    {locale === 'id' ? "Tanggal Pembayaran" : "Payment Date"}
                  </label>
                  <input
                    type="date"
                    className="form-control"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    {locale === 'id' ? 'No. Bukti Transfer / Ref' : 'Transfer Proof / Ref #'}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder={locale === 'id' ? "Contoh: TRF-BCA-82910" : "Example: TRF-BCA-82910"}
                    value={payReferenceNumber}
                    onChange={(e) => setPayReferenceNumber(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  {locale === 'id' ? "Catatan Pembayaran" : "Payment Notes"}
                </label>
                <input
                  type="text"
                  className="form-control"
                  placeholder={locale === 'id' ? "Catatan opsional..." : "Optional notes..."}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setPayModalOpen(false)}>
                  {locale === 'id' ? "Batal" : "Cancel"}
                </button>
                <button type="submit" className="btn btn-primary" disabled={submittingPay}>
                  {submittingPay ? (locale === 'id' ? "Memproses..." : "Processing...") : (locale === 'id' ? "Simpan Pembayaran Faktur" : "Save Invoice Payment")}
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
    <Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-muted)' }}><span className="spinner spinner-sm" /></div>}>
      <SalesInvoicesContent />
    </Suspense>
  );
}
