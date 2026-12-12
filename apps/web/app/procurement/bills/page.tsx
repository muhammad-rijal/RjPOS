'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { SearchableSelect, SearchableMultiSelect } from '@/components/common/SearchableSelect';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';
import { StatCard, StatGrid } from '@/components/common/StatCard';

interface TaxOption {
  id: string;
  name: string;
  rate: number;
  scope?: 'SALES' | 'PURCHASE' | 'BOTH';
  isDefault?: boolean;
}

interface PaymentMethodOption {
  id: string;
  code: string;
  name: string;
  type: string;
}

interface PurchaseOrderOption {
  id: string;
  poNumber: string;
  orderDate: string;
  supplierId: string;
  supplier?: { name: string };
  status: string;
  totalAmount: number;
}

interface BillablePoLine {
  poLineId: string;
  productId: string;
  variantId?: string | null;
  variantName?: string | null;
  productName: string;
  sku: string;
  code?: string;
  uomId: string;
  uomName: string;
  unitPrice: number;
  taxRate: number;
  invoicePolicy: 'ORDERED_QTY' | 'RECEIVED_QTY';
  qtyOrdered: number;
  qtyReceived: number;
  alreadyBilledQty: number;
  billableQty: number;
  isFullyBilled: boolean;
  canBill: boolean;
  billableReason: string;
}

interface BillablePoInfo {
  po: {
    id: string;
    poNumber: string;
    orderDate: string;
    expectedDeliveryDate?: string;
    status: string;
    notes?: string;
    totalAmount: number;
    supplier: { id: string; name: string; code: string };
  };
  isAllFullyBilled: boolean;
  lines: BillablePoLine[];
}

interface PurchaseInvoiceLineItem {
  id?: string;
  product?: { name: string; sku: string };
  qty: number;
  unitPrice: number;
  subtotal: number;
}

interface SupplierDebtItem {
  id: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: string;
}

interface ApAllocationItem {
  id: string;
  amount: number;
  paymentMethodId?: string;
  paymentMethod?: { id: string; name: string; type: string };
  referenceNumber?: string;
  allocatedAt: string;
  notes?: string;
}

interface PurchaseInvoiceItem {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplier?: { id: string; name: string; code: string };
  purchaseReceiptId?: string;
  purchaseReceipt?: { id: string; receiptNumber: string; purchaseOrder?: { id: string; poNumber: string } };
  invoiceDate: string;
  dueDate?: string;
  status: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED' | 'VOIDED';
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  outstandingAmount: number;
  lines?: PurchaseInvoiceLineItem[];
  supplierDebts?: SupplierDebtItem[];
  apAllocations?: ApAllocationItem[];
  createdAt: string;
}

const STATUS_MAP: Record<string, { label: string; en: string; badge: string }> = {
  UNPAID: { label: 'Belum Lunas', en: 'Unpaid', badge: 'badge-danger' },
  PARTIALLY_PAID: { label: 'Dibayar Sebagian', en: 'Partially Paid', badge: 'badge-warning' },
  PAID: { label: 'Lunas', en: 'Paid', badge: 'badge-success' },
  CANCELLED: { label: 'Dibatalkan (VOID)', en: 'Voided', badge: 'badge-neutral' },
  VOIDED: { label: 'Dibatalkan (VOID)', en: 'Voided', badge: 'badge-neutral' },
};

function VendorBillsContent() {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const { activeOutlet, selectedOutletIds } = useAuth();
  const searchParams = useSearchParams();
  const initialPoId = searchParams.get('poId') || '';

  const [invoices, setInvoices] = useState<PurchaseInvoiceItem[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderOption[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Table filters & Pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Create Bill Modal State
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState<string>(initialPoId);
  const [billablePoInfo, setBillablePoInfo] = useState<BillablePoInfo | null>(null);
  const [loadingPoInfo, setLoadingPoInfo] = useState(false);

  const [taxes, setTaxes] = useState<TaxOption[]>([]);
  const [billLines, setBillLines] = useState<{
    poLineId: string;
    productId: string;
    variantId?: string | null;
    uomId?: string;
    qty: number;
    unitPrice: number;
    taxIds: string[];
  }[]>([]);
  const [billDueDate, setBillDueDate] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  );
  const [billTaxAmount, setBillTaxAmount] = useState(0);
  const [billNotes, setBillNotes] = useState('');

  // Pay Bill Modal State
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<PurchaseInvoiceItem | null>(null);
  const [payForm, setPayForm] = useState<{
    amount: number | '';
    paymentMethodId: string;
    referenceNumber: string;
    paymentDate: string;
    notes: string;
  }>({
    amount: '',
    paymentMethodId: '',
    referenceNumber: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  // Detail View Modal
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailInvoice, setDetailInvoice] = useState<PurchaseInvoiceItem | null>(null);

  // Supervisor list for PIN authorization
  const [supervisors, setSupervisors] = useState<any[]>([]);

  // Void Bill Modal State
  const [voidBillModalOpen, setVoidBillModalOpen] = useState(false);
  const [billToVoid, setBillToVoid] = useState<PurchaseInvoiceItem | null>(null);
  const [voidBillSupervisorUserId, setVoidBillSupervisorUserId] = useState('');
  const [voidBillPin, setVoidBillPin] = useState('');
  const [voidBillReason, setVoidBillReason] = useState('');
  const [submittingVoidBill, setSubmittingVoidBill] = useState(false);

  // Void AP Payment Modal State
  const [voidPaymentModalOpen, setVoidPaymentModalOpen] = useState(false);
  const [allocationToVoid, setAllocationToVoid] = useState<ApAllocationItem | null>(null);
  const [voidPaymentSupervisorUserId, setVoidPaymentSupervisorUserId] = useState('');
  const [voidPaymentPin, setVoidPaymentPin] = useState('');
  const [voidPaymentReason, setVoidPaymentReason] = useState('');
  const [submittingVoidPayment, setSubmittingVoidPayment] = useState(false);

  const loadSupervisors = async () => {
    try {
      const res: any = await api.get('/company/supervisors');
      const sups = Array.isArray(res) ? res : res?.data || [];
      setSupervisors(sups);
    } catch (e) {
      console.warn('Failed loading supervisors', e);
    }
  };

  const handleOpenVoidBill = (bill: PurchaseInvoiceItem) => {
    const paidSoFar = bill.totalAmount - bill.outstandingAmount;
    if (paidSoFar > 0.001 || (bill.apAllocations && bill.apAllocations.length > 0)) {
      showToast(locale === 'id' ? `Tagihan #${bill.invoiceNumber} memiliki pembayaran aktif sebesar ${fmtCurrency(paidSoFar)}. Silakan lakukan Batal Bayar pada riwayat pembayaran terlebih dahulu.` : `Bill #${bill.invoiceNumber} has active payments. Please void payments first.`, 'error');
      return;
    }
    loadSupervisors();
    setBillToVoid(bill);
    setVoidBillSupervisorUserId('');
    setVoidBillPin('');
    setVoidBillReason('');
    setVoidBillModalOpen(true);
  };

  const handleVoidBillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billToVoid) return;
    if (!voidBillPin.trim() || !voidBillReason.trim()) {
      showToast((locale === 'id' ? 'PIN Supervisor dan Alasan Batal Tagihan wajib diisi' : 'Supervisor PIN and Bill Cancellation Reason are required'), 'error');
      return;
    }
    if (supervisors.length > 0 && !voidBillSupervisorUserId) {
      showToast((locale === 'id' ? 'Pilih User Supervisor yang memberikan otorisasi' : 'Select the authorizing Supervisor user'), 'error');
      return;
    }

    setSubmittingVoidBill(true);
    try {
      await api.post(`/procurement/purchase-invoices/${billToVoid.id}/void`, {
        supervisorPin: voidBillPin,
        supervisorUserId: voidBillSupervisorUserId || undefined,
        reason: voidBillReason,
      });
      showToast(locale === 'id' ? `Tagihan #${billToVoid.invoiceNumber} berhasil dibatalkan (VOID).` : `Bill #${billToVoid.invoiceNumber} voided.`, 'success');
      setVoidBillModalOpen(false);
      setDetailModalOpen(false);
      setBillToVoid(null);
      await loadData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal membatalkan tagihan vendor' : 'Failed to cancel vendor bill'), 'error');
    } finally {
      setSubmittingVoidBill(false);
    }
  };

  const handleOpenVoidPayment = (alloc: ApAllocationItem) => {
    loadSupervisors();
    setAllocationToVoid(alloc);
    setVoidPaymentSupervisorUserId('');
    setVoidPaymentPin('');
    setVoidPaymentReason('');
    setVoidPaymentModalOpen(true);
  };

  const handleVoidPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocationToVoid) return;
    if (!voidPaymentPin.trim() || !voidPaymentReason.trim()) {
      showToast((locale === 'id' ? 'PIN Supervisor dan Alasan Batal Bayar wajib diisi' : 'Supervisor PIN and Payment Cancellation Reason are required'), 'error');
      return;
    }
    if (supervisors.length > 0 && !voidPaymentSupervisorUserId) {
      showToast((locale === 'id' ? 'Pilih User Supervisor yang memberikan otorisasi' : 'Select the authorizing Supervisor user'), 'error');
      return;
    }

    setSubmittingVoidPayment(true);
    try {
      await api.post(`/procurement/purchase-invoices/payments/${allocationToVoid.id}/void`, {
        supervisorPin: voidPaymentPin,
        supervisorUserId: voidPaymentSupervisorUserId || undefined,
        reason: voidPaymentReason,
      });
      showToast(locale === 'id' ? 'Pembayaran vendor berhasil dibatalkan (VOID).' : 'AP Payment voided.', 'success');
      setVoidPaymentModalOpen(false);
      setAllocationToVoid(null);
      await loadData();
      if (detailInvoice) {
        // Refresh detail view
        const fresh = await api.get<PurchaseInvoiceItem>(`/procurement/purchase-invoices/${detailInvoice.id}`);
        setDetailInvoice(fresh);
      }
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal membatalkan pembayaran vendor' : 'Failed to cancel vendor payment'), 'error');
    } finally {
      setSubmittingVoidPayment(false);
    }
  };


  const loadData = async () => {
    try {
      setLoading(true);
      const [invRes, poRes, pmRes, taxesRes, supsRes] = await Promise.all([
        api.get<PurchaseInvoiceItem[]>('/procurement/purchase-invoices'),
        api.get<PurchaseOrderOption[]>('/procurement/purchase-orders'),
        api.get<PaymentMethodOption[]>('/company/payment-methods'),
        api.get<TaxOption[]>('/company/taxes').catch(() => []),
        api.get<any[]>('/company/supervisors').catch(() => []),
      ]);

      setInvoices(Array.isArray(invRes) ? invRes : (invRes as any)?.data || []);
      const allPos = Array.isArray(poRes) ? poRes : (poRes as any)?.data || [];
      setPurchaseOrders(allPos.filter((p: any) => p.status !== 'DRAFT' && p.status !== 'CANCELLED'));
      setPaymentMethods(Array.isArray(pmRes) ? pmRes : (pmRes as any)?.data || []);
      setTaxes(Array.isArray(taxesRes) ? taxesRes : []);
      const sups = Array.isArray(supsRes) ? supsRes : (supsRes as any)?.data || [];
      setSupervisors(sups);
    } catch (err: any) {
      console.warn('Failed loading vendor bills data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    if (initialPoId) {
      setSelectedPoId(initialPoId);
      setCreateModalOpen(true);
    }
  }, [selectedOutletIds]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  useEffect(() => {
    const handleOutletChanged = () => {
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  // Purchase taxes only
  const purchaseTaxes = taxes.filter(
    (tax) => !tax.scope || tax.scope === 'PURCHASE' || tax.scope === 'BOTH',
  );

  const loadBillablePo = async (poId: string) => {
    if (!poId) {
      setBillablePoInfo(null);
      setBillLines([]);
      setBillTaxAmount(0);
      return;
    }
    try {
      setLoadingPoInfo(true);
      const data = await api.get<BillablePoInfo>(`/procurement/purchase-orders/${poId}/billable`);
      setBillablePoInfo(data);
      
      // Default tax ids for purchase
      const defaultTaxIds = purchaseTaxes.filter((t) => t.isDefault).map((t) => t.id);

      // Initialize bill lines with max billable qty and default/PO taxes
      const initialLines = data.lines.map((l) => {
        let lineTaxIds = defaultTaxIds;
        if (l.taxRate > 0) {
          const matchingTax = purchaseTaxes.find((t) => t.rate === l.taxRate);
          if (matchingTax) lineTaxIds = [matchingTax.id];
        }
        return {
          poLineId: l.poLineId,
          productId: l.productId,
          variantId: l.variantId ?? null,
          uomId: l.uomId,
          qty: l.billableQty,
          unitPrice: l.unitPrice,
          taxIds: lineTaxIds,
        };
      });

      setBillLines(initialLines);

      // Auto-compute initial tax amount
      const computedTax = initialLines.reduce((sum, l) => {
        const lineTaxRate = (l.taxIds || []).reduce((rateAcc, taxId) => {
          const found = purchaseTaxes.find((t) => t.id === taxId);
          return rateAcc + (found?.rate || 0);
        }, 0);
        return sum + l.qty * l.unitPrice * (lineTaxRate / 100);
      }, 0);
      setBillTaxAmount(computedTax);
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal memuat status faktur PO' : 'Failed to load PO invoice status'), 'error');
      setBillablePoInfo(null);
    } finally {
      setLoadingPoInfo(false);
    }
  };

  useEffect(() => {
    if (selectedPoId) {
      loadBillablePo(selectedPoId);
    }
  }, [selectedPoId]);

  const updateBillQty = (poLineId: string, qty: number) => {
    setBillLines((prev) => {
      const next = prev.map((l) => (l.poLineId === poLineId ? { ...l, qty: Math.max(0, qty) } : l));
      const computedTax = next.reduce((sum, l) => {
        const lineTaxRate = (l.taxIds || []).reduce((rateAcc, taxId) => {
          const found = purchaseTaxes.find((t) => t.id === taxId);
          return rateAcc + (found?.rate || 0);
        }, 0);
        return sum + l.qty * l.unitPrice * (lineTaxRate / 100);
      }, 0);
      setBillTaxAmount(computedTax);
      return next;
    });
  };

  const updateBillLineTaxes = (poLineId: string, taxIds: string[]) => {
    setBillLines((prev) => {
      const next = prev.map((l) => (l.poLineId === poLineId ? { ...l, taxIds } : l));
      const computedTax = next.reduce((sum, l) => {
        const lineTaxRate = (l.taxIds || []).reduce((rateAcc, taxId) => {
          const found = purchaseTaxes.find((t) => t.id === taxId);
          return rateAcc + (found?.rate || 0);
        }, 0);
        return sum + l.qty * l.unitPrice * (lineTaxRate / 100);
      }, 0);
      setBillTaxAmount(computedTax);
      return next;
    });
  };

  const handleOpenCreateModal = () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showToast(
        locale === 'id'
          ? 'Silakan pilih cabang outlet aktif spesifik pada Header sebelum membuat Faktur Pembelian.'
          : 'Please select a specific active outlet in the Header before creating a Vendor Bill.',
        'error',
      );
      return;
    }
    setSelectedPoId(initialPoId);
    setBillablePoInfo(null);
    setBillLines([]);
    setBillNotes('');
    setBillTaxAmount(0);
    setCreateModalOpen(true);
    if (initialPoId) {
      loadBillablePo(initialPoId);
    }
  };

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billablePoInfo) {
      showToast('Silakan pilih Purchase Order (PO) terlebih dahulu.', 'error');
      return;
    }

    const activeLines = billLines.filter((l) => l.qty > 0);
    if (activeLines.length === 0) {
      showToast((locale === 'id' ? 'Isi kuantitas faktur minimal untuk satu barang yang dapat difakturkan.' : 'Enter an invoice quantity for at least one invoiceable item.'), 'error');
      return;
    }

    // Validate each line against invoice policy
    for (const item of activeLines) {
      const poLineInfo = billablePoInfo.lines.find((l) => l.poLineId === item.poLineId);
      if (!poLineInfo) continue;

      if (item.qty > poLineInfo.billableQty) {
        showToast(
          `Kuantitas faktur untuk ${poLineInfo.productName} (${item.qty}) melebihi kuantitas yang diizinkan (${poLineInfo.billableQty}).`,
          'error',
        );
        return;
      }
    }

    setCreateSubmitting(true);
    try {
      await api.post('/procurement/purchase-invoices', {
        purchaseOrderId: billablePoInfo.po.id,
        supplierId: billablePoInfo.po.supplier.id,
        dueDate: billDueDate ? new Date(billDueDate).toISOString() : undefined,
        taxAmount: Number(billTaxAmount || 0),
        notes: billNotes || undefined,
        // Varian dikirim per baris agar batas faktur dihitung per produk + varian
        lines: activeLines.map(({ poLineId: _poLineId, ...rest }) => ({ ...rest, variantId: rest.variantId || undefined })),
      });

      showToast((locale === 'id' ? 'Faktur Pembelian (Vendor Bill) berhasil dibuat & tercatat pada Hutang Dagang (AP).' : 'Vendor Bill created & recorded in Accounts Payable (AP).'), 'success');
      setCreateModalOpen(false);
      await loadData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal membuat faktur pembelian' : 'Failed to create vendor bill'), 'error');
    } finally {
      setCreateSubmitting(false);
    }
  };

  const openPayModal = (inv: PurchaseInvoiceItem) => {
    setSelectedInvoice(inv);
    setPayForm({
      amount: inv.outstandingAmount,
      paymentMethodId: paymentMethods[0]?.id || '',
      referenceNumber: '',
      paymentDate: new Date().toISOString().slice(0, 10),
      notes: `Pembayaran tagihan ${inv.invoiceNumber}`,
    });
    setPayModalOpen(true);
  };

  const handlePayBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;

    const amount = Number(payForm.amount);
    if (!amount || amount <= 0) {
      showToast((locale === 'id' ? 'Nominal pembayaran tidak valid' : 'Invalid payment amount'), 'error');
      return;
    }
    if (amount > selectedInvoice.outstandingAmount + 0.001) {
      showToast(`Nominal pembayaran melebihi sisa tagihan (${fmtCurrency(selectedInvoice.outstandingAmount)})`, 'error');
      return;
    }
    if (!payForm.paymentMethodId) {
      showToast((locale === 'id' ? 'Pilih metode pembayaran' : 'Select a payment method'), 'error');
      return;
    }

    setPaySubmitting(true);
    try {
      await api.post(`/procurement/purchase-invoices/${selectedInvoice.id}/pay`, {
        amount,
        paymentMethodId: payForm.paymentMethodId,
        referenceNumber: payForm.referenceNumber || undefined,
        paymentDate: payForm.paymentDate ? new Date(payForm.paymentDate).toISOString() : undefined,
        notes: payForm.notes || undefined,
      });

      showToast((locale === 'id' ? 'Pembayaran tagihan berhasil dicatat ke buku Hutang Dagang (AP).' : 'Bill payment recorded in Accounts Payable (AP).'), 'success');
      setPayModalOpen(false);
      setSelectedInvoice(null);
      await loadData();
    } catch (err: any) {
      showToast(err.message || (locale === 'id' ? 'Gagal mencatat pembayaran' : 'Failed to record payment'), 'error');
    } finally {
      setPaySubmitting(false);
    }
  };

  const openDetailModal = async (inv: PurchaseInvoiceItem) => {
    try {
      const full = await api.get<PurchaseInvoiceItem>(`/procurement/purchase-invoices/${inv.id}`);
      setDetailInvoice(full);
      setDetailModalOpen(true);
    } catch {
      setDetailInvoice(inv);
      setDetailModalOpen(true);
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
        color: 'var(--color-danger, #ef4444)',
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
      bg: 'var(--bg-canvas, #f3f4f6)',
      border: 'var(--border-subtle, #e5e7eb)',
      icon: '📅',
    };
  };

  const totalOutstanding = invoices.reduce((s, i) => s + (i.status !== 'CANCELLED' && i.status !== 'VOIDED' ? Number(i.outstandingAmount || 0) : 0), 0);
  const totalInvoiced = invoices.reduce((s, i) => s + (i.status !== 'CANCELLED' && i.status !== 'VOIDED' ? Number(i.totalAmount || 0) : 0), 0);
  const totalPaid = totalInvoiced - totalOutstanding;

  const overdueBills = invoices.filter((i) => {
    if (i.status === 'PAID' || i.status === 'CANCELLED' || i.status === 'VOIDED' || (i.outstandingAmount || 0) <= 0.001) return false;
    return i.dueDate && new Date(i.dueDate) < new Date();
  });
  const overdueTotalAmount = overdueBills.reduce((s, i) => s + Number(i.outstandingAmount || 0), 0);

  const filteredInvoices = invoices.filter((inv) => {
    if (statusFilter === 'OVERDUE') {
      if (inv.status === 'PAID' || inv.status === 'CANCELLED' || inv.status === 'VOIDED' || (inv.outstandingAmount || 0) <= 0.001) return false;
      if (!inv.dueDate || new Date(inv.dueDate) >= new Date()) return false;
    } else if (statusFilter !== 'ALL' && inv.status !== statusFilter) {
      return false;
    }
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.supplier?.name.toLowerCase().includes(q) ||
      inv.purchaseReceipt?.receiptNumber.toLowerCase().includes(q)
    );
  });

  const paginatedInvoices = filteredInvoices.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const subtotalCalculated = billLines.reduce((acc, l) => acc + l.qty * l.unitPrice, 0);
  const totalCalculated = subtotalCalculated + Number(billTaxAmount || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
            {locale === 'id' ? 'Faktur Pembelian & Hutang Dagang (AP)' : 'Vendor Bills & Accounts Payable'}
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '13px' }}>
            {locale === 'id'
              ? 'Kelola faktur tagihan supplier berdasarkan Purchase Order (PO), pencocokan kebijakan faktur (Invoice Policy), dan pelunasan AP.'
              : 'Manage supplier bills based on Purchase Orders (PO), invoice policy validation, and AP settlements.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button type="button" onClick={handleOpenCreateModal} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{locale === 'id' ? 'Buat Faktur Tagihan (Bill)' : 'New Vendor Bill'}</span>
          </button>
        </div>
      </div>

      {/* Due Date Overdue Alert Banner */}
      {overdueBills.length > 0 && (
        <div
          style={{
            background: 'var(--color-danger-bg)',
            border: '1px solid rgba(239, 68, 68, 0.25)',
            borderRadius: '8px',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--danger, #ef4444)' }}>
            <div style={{ fontSize: '13px' }}>
              <strong>{locale === 'id' ? "Perhatian Hutang Jatuh Tempo:" : "Payables Due Warning:"}</strong> Terdapat{' '}
              <strong>{overdueBills.length} Tagihan Vendor (Bill)</strong> yang telah melewati tanggal jatuh tempo dengan sisa tagihan{' '}
              <strong>{fmtCurrency(overdueTotalAmount)}</strong>.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-xs btn-outline"
            style={{ borderColor: 'var(--danger, #ef4444)', color: 'var(--danger, #ef4444)', fontWeight: 600 }}
            onClick={() => setStatusFilter(statusFilter === 'OVERDUE' ? 'ALL' : 'OVERDUE')}
          >
            {statusFilter === 'OVERDUE' ? (locale === 'id' ? '✕ Tampilkan Semua' : '✕ Show All') : (locale === 'id' ? 'Lihat Tagihan Lewat Tempo' : 'View Overdue Bills')}
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <StatGrid>
        <StatCard
          label={locale === 'id' ? 'Total Tagihan Faktur' : 'Total Invoiced'}
          value={fmtCurrency(totalInvoiced)}
          hint={locale === 'id' ? `${invoices.length} dokumen faktur` : `${invoices.length} invoice documents`}
        />
        <StatCard
          label={locale === 'id' ? 'Sisa Hutang Dagang (AP)' : 'Outstanding Payables (AP)'}
          value={fmtCurrency(totalOutstanding)}
          tone={overdueBills.length > 0 ? 'danger' : totalOutstanding > 0 ? 'warning' : 'neutral'}
          hint={locale === 'id' ? 'Hutang aktif ke supplier' : 'Active payables to suppliers'}
        />
        <StatCard
          label={locale === 'id' ? 'Total Telah Dibayar' : 'Total Paid'}
          value={fmtCurrency(totalPaid)}
          hint={locale === 'id' ? 'Alokasi pembayaran AP' : 'AP payment allocations'}
        />
      </StatGrid>

      {/* Filters */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '240px' }}>
            <input
              type="text"
              placeholder={locale === 'id' ? 'Cari nomor faktur, supplier, no PO...' : 'Search invoice #, supplier, PO #...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="form-control"
            />
          </div>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            {['ALL', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'].map((st) => (
              <button
                key={st}
                type="button"
                className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setStatusFilter(st)}
              >
                {st === 'ALL' ? (locale === 'id' ? 'Semua' : 'All') : (locale === 'id' ? STATUS_MAP[st]?.label : STATUS_MAP[st]?.en) || st}
              </button>
            ))}
            {overdueBills.length > 0 && (
              <button
                type="button"
                className={`btn btn-sm ${statusFilter === 'OVERDUE' ? 'btn-danger' : 'btn-secondary'}`}
                style={statusFilter !== 'OVERDUE' ? { borderColor: 'rgba(239, 68, 68, 0.4)', color: 'var(--danger, #ef4444)' } : {}}
                onClick={() => setStatusFilter('OVERDUE')}
              >
                {locale === 'id' ? `Lewat Tempo (${overdueBills.length})` : `Overdue (${overdueBills.length})`}
              </button>
            )}
          </div>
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

      {/* Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table className="table" style={{ margin: 0 }}>
            <thead>
              <tr>
                <th>{locale === 'id' ? 'No. Faktur' : 'Invoice #'}</th>
                <th>{locale === 'id' ? 'Supplier' : 'Supplier'}</th>
                <th>{locale === 'id' ? 'Tanggal Faktur' : 'Invoice Date'}</th>
                <th>{locale === 'id' ? 'Jatuh Tempo' : 'Due Date'}</th>
                <th>{locale === 'id' ? 'Status' : 'Status'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tagihan' : 'Total Amount'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Hutang' : 'Outstanding'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Memuat daftar faktur tagihan...' : 'Loading vendor bills...'}
                  </td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Tidak ada faktur tagihan yang sesuai.' : 'No vendor bills found.'}
                  </td>
                </tr>
              ) : (
                paginatedInvoices.map((inv) => {
                  const st = STATUS_MAP[inv.status] || { label: inv.status, en: inv.status, badge: 'badge-neutral' };
                  const canPay = inv.status !== 'PAID' && inv.status !== 'CANCELLED' && inv.status !== 'VOIDED' && inv.outstandingAmount > 0;
                  const isSettled = inv.status === 'PAID' || inv.status === 'CANCELLED' || inv.status === 'VOIDED' || (inv.outstandingAmount || 0) <= 0.001;
                  const dueStatus = getDueDateStatus(inv.dueDate, isSettled);

                  return (
                    <tr key={inv.id}>
                      <td style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}>
                        {inv.invoiceNumber}
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{inv.supplier?.name || '-'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{inv.supplier?.code}</div>
                      </td>
                      <td>{fmtDate(inv.invoiceDate)}</td>
                      <td>
                        <div>{fmtDate(inv.dueDate)}</div>
                        {dueStatus && (
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '10px',
                              fontWeight: 700,
                              color: dueStatus.color,
                              background: dueStatus.bg,
                              border: `1px solid ${dueStatus.border}`,
                              borderRadius: '4px',
                              padding: '1px 6px',
                              marginTop: '3px',
                            }}
                          >
                            <span>{dueStatus.label}</span>
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${st.badge}`}>{locale === 'id' ? st.label : st.en}</span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>
                        {fmtCurrency(inv.totalAmount)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: inv.outstandingAmount > 0 ? 'var(--danger)' : 'var(--success)' }}>
                        {fmtCurrency(inv.outstandingAmount)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <ActionMenu
                          size="sm"
                          align="right"
                          actions={[
                            {
                              label: locale === 'id' ? 'Detail Faktur' : 'View Bill',
                              onClick: () => openDetailModal(inv),
                              icon: (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                  <circle cx="12" cy="12" r="3" />
                                </svg>
                              ),
                            },
                            ...(canPay
                              ? [
                                  {
                                    label: locale === 'id' ? 'Catat Pembayaran AP' : 'Pay Bill (AP)',
                                    onClick: () => openPayModal(inv),
                                    icon: (
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
                                        <line x1="1" y1="10" x2="23" y2="10" />
                                      </svg>
                                    ),
                                  },
                                ]
                              : []),
                            ...(inv.status !== 'CANCELLED'
                              ? [
                                  {
                                    label: locale === 'id' ? 'Batal Tagihan (Void)' : 'Void Bill',
                                    onClick: () => handleOpenVoidBill(inv),
                                    danger: true,
                                    icon: (
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <line x1="18" y1="6" x2="6" y2="18" />
                                        <line x1="6" y1="6" x2="18" y2="18" />
                                      </svg>
                                    ),
                                  },
                                ]
                              : []),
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

        {/* Standardized Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredInvoices.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel={locale === 'id' ? 'faktur tagihan' : 'bills'}
        />
      </div>

      {/* Create Bill Modal */}
      {createModalOpen && (
        <ModalPortal isOpen={createModalOpen} onClose={() => setCreateModalOpen(false)}>
          <div className="modal-card modal-card-lg">
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                {locale === 'id' ? 'Buat Faktur Pembelian (Vendor Bill)' : 'Create Vendor Bill'}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setCreateModalOpen(false)}
                disabled={createSubmitting}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateBill}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Step 1: Select Purchase Order */}
                <div style={{ background: 'var(--bg-card-hover)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                    <label className="form-label" style={{ fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                      {locale === 'id' ? '1. Pilih Purchase Order (PO) *' : '1. Select Purchase Order (PO) *'}
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 10px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', fontSize: '12px' }}>
                      <span>{locale === 'id' ? "Outlet Aktif:" : "Active Outlet:"} <strong>{activeOutlet?.name || '-'}</strong></span>
                      <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>{locale === 'id' ? "Otomatis" : "Automatic"}</span>
                    </div>
                  </div>
                  <SearchableSelect
                    placeholder={locale === 'id' ? '-- Cari / Pilih Nomor PO atau Supplier --' : '-- Search / Select PO # or Supplier --'}
                    value={selectedPoId}
                    onChange={(val) => setSelectedPoId(val)}
                    options={purchaseOrders
                      .filter((po: any) => {
                        if (!activeOutlet?.id || activeOutlet.id === 'ALL') return true;
                        const poOutId = po.outletId || po.outlet?.id || po.warehouse?.outletId;
                        return !poOutId || poOutId === activeOutlet.id;
                      })
                      .map((po) => ({
                        value: po.id,
                        label: `${po.poNumber} - ${po.supplier?.name || 'Supplier'} [${po.status}] (${fmtCurrency(po.totalAmount)})`,
                      }))}
                  />
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                    {locale === 'id'
                      ? 'Faktur Pembelian diterbitkan berdasarkan Purchase Order dan menghormati kebijakan faktur produk (Berdasarkan Pesanan vs Berdasarkan Penerimaan GRN).'
                      : 'Bills are generated against Purchase Orders and respect product invoice policies.'}
                  </p>
                </div>

                {loadingPoInfo && (
                  <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Memeriksa status penerimaan barang & faktur PO...' : 'Checking PO billable items...'}
                  </div>
                )}

                {/* Step 2: PO Summary */}
                {billablePoInfo && (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                      <div className="card" style={{ padding: '12px', background: 'var(--bg-card)' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SUPPLIER</div>
                        <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{billablePoInfo.po.supplier.name}</div>
                      </div>
                      <div className="card" style={{ padding: '12px', background: 'var(--bg-card)' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "TANGGAL PO" : "PO DATE"}</div>
                        <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{fmtDate(billablePoInfo.po.orderDate)}</div>
                      </div>
                      <div className="card" style={{ padding: '12px', background: 'var(--bg-card)' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>STATUS PO</div>
                        <div style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}>{billablePoInfo.po.status}</div>
                      </div>
                    </div>

                    {billablePoInfo.isAllFullyBilled && (
                      <div className="alert alert-warning" style={{ fontSize: '13px' }}>
                        {locale === 'id' ? 'Purchase Order ini sudah difakturkan penuh (100%). Tidak ada item tersisa yang dapat difakturkan.' : 'This PO is already fully billed.'}
                      </div>
                    )}

                    {/* Step 3: Bill Lines Table */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <label className="form-label" style={{ fontWeight: 700, margin: 0 }}>
                          {locale === 'id' ? '2. Rincian Item yang Difakturkan' : '2. Invoiced Items'}
                        </label>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? 'Periksa kebijakan faktur dan jumlah yang dapat difakturkan' : 'Verify invoice policies and billable quantities'}
                        </span>
                      </div>

                      <div className="table-responsive" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
                        <table className="table" style={{ margin: 0, fontSize: '13px' }}>
                          <thead>
                            <tr>
                              <th>{locale === 'id' ? 'Produk / SKU' : 'Product / SKU'}</th>
                              <th>{locale === 'id' ? 'Kebijakan Faktur' : 'Invoice Policy'}</th>
                              <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Dipesan' : 'Ordered'}</th>
                              <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Diterima' : 'Received'}</th>
                              <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Sudah Difaktur' : 'Billed'}</th>
                              <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Sisa Faktur' : 'Billable'}</th>
                              <th style={{ width: '110px', textAlign: 'center' }}>{locale === 'id' ? 'Qty Faktur *' : 'Qty to Bill *'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                              <th style={{ minWidth: '180px' }}>{locale === 'id' ? 'Pajak (Multi-Tax)' : 'Taxes'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal' : 'Subtotal'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {billablePoInfo.lines.map((line) => {
                              const currentLine = billLines.find((l) => l.poLineId === line.poLineId);
                              const qtyToBill = currentLine?.qty || 0;
                              const lineSubtotal = qtyToBill * line.unitPrice;
                              const isOverLimit = qtyToBill > line.billableQty;

                              const lineTaxRate = (currentLine?.taxIds || []).reduce((rateAcc, taxId) => {
                                const found = purchaseTaxes.find((t) => t.id === taxId);
                                return rateAcc + (found?.rate || 0);
                              }, 0);

                              return (
                                <tr key={line.poLineId} style={{ background: qtyToBill > 0 ? 'var(--color-info-bg)' : undefined }}>
                                  <td>
                                    <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{line.productName}</div>
                                    {line.variantName && (
                                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                        {locale === 'id' ? 'Varian' : 'Variant'}: {line.variantName}
                                      </div>
                                    )}
                                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SKU: {line.sku}</div>
                                  </td>
                                  <td>
                                    <span className={`badge ${line.invoicePolicy === 'ORDERED_QTY' ? 'badge-primary' : 'badge-neutral'}`} style={{ fontSize: '11px' }}>
                                      {line.invoicePolicy === 'ORDERED_QTY'
                                        ? (locale === 'id' ? 'By Pesanan' : 'By Order')
                                        : (locale === 'id' ? 'By Penerimaan GRN' : 'By Delivery')}
                                    </span>
                                  </td>
                                  <td style={{ textAlign: 'center' }}>{line.qtyOrdered}</td>
                                  <td style={{ textAlign: 'center', fontWeight: 700 }}>
                                    {line.qtyReceived}
                                  </td>
                                  <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{line.alreadyBilledQty}</td>
                                  <td style={{ textAlign: 'center', fontWeight: 700, color: line.billableQty > 0 ? 'var(--brand-ocean)' : 'var(--text-muted)' }}>
                                    {line.billableQty}
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      min={0}
                                      max={line.billableQty}
                                      step="any"
                                      value={qtyToBill || ''}
                                      placeholder="0"
                                      disabled={line.billableQty <= 0}
                                      onChange={(e) => updateBillQty(line.poLineId, parseFloat(e.target.value) || 0)}
                                      className={`form-control ${isOverLimit ? 'is-invalid' : ''}`}
                                      style={{
                                        textAlign: 'center',
                                        padding: '4px 8px',
                                        fontSize: '13px',
                                        fontWeight: 700,
                                      }}
                                    />
                                    {line.billableQty <= 0 && (
                                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                        {line.invoicePolicy === 'RECEIVED_QTY' && line.qtyReceived === 0
                                          ? (locale === 'id' ? 'Belum ada GRN' : 'No GRN yet')
                                          : 'Lengkap'}
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ textAlign: 'right' }}>{fmtCurrency(line.unitPrice)}</td>
                                  <td>
                                    <SearchableMultiSelect
                                      placeholder={locale === 'id' ? 'Pilih Pajak...' : 'Select Taxes...'}
                                      options={purchaseTaxes.map((tax) => ({
                                        value: tax.id,
                                        label: `${tax.name} (${tax.rate}%)`,
                                      }))}
                                      values={currentLine?.taxIds || []}
                                      onChange={(selectedIds) => updateBillLineTaxes(line.poLineId, selectedIds)}
                                    />
                                    {lineTaxRate > 0 && (
                                      <div style={{ fontSize: '10px', color: 'var(--brand-ocean)', fontWeight: 600, marginTop: '2px' }}>
                                        Total Tarif: {lineTaxRate}%
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ textAlign: 'right', fontWeight: 700, color: qtyToBill > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                                    {fmtCurrency(lineSubtotal)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Step 4: Terms & Due Date & Tax */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">{locale === 'id' ? 'Tanggal Jatuh Tempo (Due Date) *' : 'Due Date *'}</label>
                        <input
                          type="date"
                          className="form-control"
                          value={billDueDate}
                          onChange={(e) => setBillDueDate(e.target.value)}
                          required
                        />
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">
                          {locale === 'id' ? 'Total Nominal Pajak (PPN / PPh)' : 'Total Tax Amount'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          className="form-control"
                          value={billTaxAmount || ''}
                          placeholder="0"
                          onChange={(e) => setBillTaxAmount(parseFloat(e.target.value) || 0)}
                        />
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', display: 'block' }}>
                          {locale === 'id' ? "Dihitung otomatis dari pilihan multi-pajak per item baris, atau dapat disesuaikan manual." : "Calculated automatically from multi-tax selections per line item, or can be adjusted manually."}
                        </span>
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">{locale === 'id' ? 'Catatan Tagihan' : 'Notes'}</label>
                        <input
                          type="text"
                          className="form-control"
                          placeholder={locale === 'id' ? 'No faktur fisik supplier, termin...' : 'Physical bill #, terms...'}
                          value={billNotes}
                          onChange={(e) => setBillNotes(e.target.value)}
                        />
                      </div>
                    </div>

                    {/* Total Summary */}
                    <div className="card" style={{ padding: '16px', background: 'var(--bg-card-hover)', display: 'flex', justifyContent: 'flex-end', gap: '32px' }}>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SUBTOTAL</div>
                        <div style={{ fontWeight: 700 }}>{fmtCurrency(subtotalCalculated)}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "PAJAK" : "TAX"}</div>
                        <div style={{ fontWeight: 700 }}>{fmtCurrency(billTaxAmount)}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "TOTAL TAGIHAN FAKTUR" : "TOTAL INVOICE AMOUNT"}</div>
                        <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--danger)' }}>{fmtCurrency(totalCalculated)}</div>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCreateModalOpen(false)}
                  disabled={createSubmitting}
                >
                  {locale === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={createSubmitting || !billablePoInfo || subtotalCalculated <= 0}
                >
                  {createSubmitting ? (locale === 'id' ? 'Menyimpan Faktur...' : 'Saving...') : (locale === 'id' ? 'Terbitkan Faktur Pembelian (AP)' : 'Issue Vendor Bill (AP)')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Pay Bill Modal */}
      {payModalOpen && selectedInvoice && (
        <ModalPortal isOpen={payModalOpen} onClose={() => setPayModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '520px' }}>
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                {locale === 'id' ? 'Alokasi Pembayaran Hutang (AP Payment)' : 'Allocate AP Payment'}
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

            <form onSubmit={handlePayBill}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="card" style={{ padding: '12px', background: 'var(--bg-card-hover)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'No. Faktur:' : 'Bill #:'}</span>
                    <strong style={{ color: 'var(--brand-ocean)' }}>{selectedInvoice.invoiceNumber}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Supplier:</span>
                    <strong>{selectedInvoice.supplier?.name}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Sisa Hutang:" : "Outstanding Payable:"}</span>
                    <strong style={{ color: 'var(--danger)', fontSize: '15px' }}>{fmtCurrency(selectedInvoice.outstandingAmount)}</strong>
                  </div>
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Nominal Bayar (Rp) *' : 'Payment Amount *'}</label>
                  <input
                    type="number"
                    min={1}
                    max={selectedInvoice.outstandingAmount}
                    step="any"
                    className="form-control"
                    value={payForm.amount}
                    onChange={(e) => setPayForm((prev) => ({ ...prev, amount: parseFloat(e.target.value) || '' }))}
                    required
                  />
                  <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setPayForm((prev) => ({ ...prev, amount: selectedInvoice.outstandingAmount }))}
                    >
                      {locale === 'id' ? 'Bayar Lunas Penuh' : 'Pay Full'}
                    </button>
                    {selectedInvoice.outstandingAmount > 100000 && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setPayForm((prev) => ({ ...prev, amount: Math.round(selectedInvoice.outstandingAmount / 2) }))}
                      >
                        50%
                      </button>
                    )}
                  </div>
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
                  disabled={paySubmitting}
                >
                  {paySubmitting ? (locale === 'id' ? 'Memproses...' : 'Processing...') : (locale === 'id' ? 'Konfirmasi Pelunasan' : 'Confirm Payment')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Detail Invoice Modal */}
      {detailModalOpen && detailInvoice && (
        <ModalPortal isOpen={detailModalOpen} onClose={() => setDetailModalOpen(false)}>
          <div className="modal-card modal-card-lg">
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                {locale === 'id' ? `Faktur: ${detailInvoice.invoiceNumber}` : `Invoice: ${detailInvoice.invoiceNumber}`}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDetailModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                <div className="card" style={{ padding: '12px', background: 'var(--bg-card-hover)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SUPPLIER</div>
                  <div style={{ fontWeight: 700 }}>{detailInvoice.supplier?.name}</div>
                </div>
                <div className="card" style={{ padding: '12px', background: 'var(--bg-card-hover)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "TANGGAL FAKTUR" : "INVOICE DATE"}</div>
                  <div style={{ fontWeight: 700 }}>{fmtDate(detailInvoice.invoiceDate)}</div>
                </div>
                <div className="card" style={{ padding: '12px', background: 'var(--bg-card-hover)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "JATUH TEMPO" : "DUE DATE"}</div>
                  <div style={{ fontWeight: 700 }}>{fmtDate(detailInvoice.dueDate)}</div>
                </div>
                <div className="card" style={{ padding: '12px', background: 'var(--bg-card-hover)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>STATUS</div>
                  <div>
                    <span className={`badge ${STATUS_MAP[detailInvoice.status]?.badge || 'badge-neutral'}`}>
                      {(locale === 'id' ? STATUS_MAP[detailInvoice.status]?.label : STATUS_MAP[detailInvoice.status]?.en) || detailInvoice.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div>
                <h4 style={{ fontSize: '14px', fontWeight: 700, marginBottom: '8px' }}>
                  {locale === 'id' ? 'Daftar Barang dalam Faktur' : 'Invoice Line Items'}
                </h4>
                <div className="table-responsive" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
                  <table className="table" style={{ margin: 0, fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                        <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Qty' : 'Qty'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal' : 'Subtotal'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailInvoice.lines?.map((line, i) => (
                        <tr key={i}>
                          <td>
                            <strong>{line.product?.name || 'Produk'}</strong>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SKU: {line.product?.sku}</div>
                          </td>
                          <td style={{ textAlign: 'center' }}>{line.qty}</td>
                          <td style={{ textAlign: 'right' }}>{fmtCurrency(line.unitPrice)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtCurrency(line.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* AP Payment History */}
              {detailInvoice.apAllocations && detailInvoice.apAllocations.length > 0 && (
                <div>
                  <h4 style={{ fontSize: '14px', fontWeight: 700, marginBottom: '8px' }}>
                    {locale === 'id' ? 'Riwayat Alokasi Pembayaran AP' : 'AP Payment Allocations'}
                  </h4>
                  <div className="table-responsive" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
                    <table className="table" style={{ margin: 0, fontSize: '13px' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'Tanggal Bayar' : 'Payment Date'}</th>
                          <th>{locale === 'id' ? 'Metode Pembayaran' : 'Payment Method'}</th>
                          <th>{locale === 'id' ? 'No. Referensi' : 'Reference #'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nominal Dibayar' : 'Payment Amount'}</th>
                          <th>{locale === 'id' ? 'Catatan' : 'Notes'}</th>
                          <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailInvoice.apAllocations.map((alloc) => (
                          <tr key={alloc.id}>
                            <td>{fmtDate(alloc.allocatedAt)}</td>
                            <td>
                              <span className="badge badge-info" style={{ fontWeight: 600 }}>
                                {alloc.paymentMethod?.name || (alloc.paymentMethodId ? 'Metode Lain' : '-')}
                              </span>
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                              {alloc.referenceNumber || '-'}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--success)' }}>
                              {fmtCurrency(alloc.amount)}
                            </td>
                            <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{alloc.notes || '-'}</td>
                            <td style={{ textAlign: 'center' }}>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                style={{ padding: '2px 8px', fontSize: '11px' }}
                                onClick={() => handleOpenVoidPayment(alloc)}
                              >
                                {locale === 'id' ? 'Batal Bayar' : 'Void'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Total Summary */}
              <div className="card" style={{ padding: '16px', background: 'var(--bg-card-hover)', display: 'flex', justifyContent: 'flex-end', gap: '32px' }}>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "TOTAL TAGIHAN" : "TOTAL BILLED"}</div>
                  <div style={{ fontWeight: 700 }}>{fmtCurrency(detailInvoice.totalAmount)}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "SISA HUTANG (AP)" : "OUTSTANDING PAYABLE (AP)"}</div>
                  <div style={{ fontSize: '18px', fontWeight: 700, color: detailInvoice.outstandingAmount > 0 ? 'var(--danger)' : 'var(--success)' }}>
                    {fmtCurrency(detailInvoice.outstandingAmount)}
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
              <div>
                {detailInvoice.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleOpenVoidBill(detailInvoice)}
                  >
                    {locale === 'id' ? 'Batal Tagihan (Void)' : 'Void Bill'}
                  </button>
                )}
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDetailModalOpen(false)}
              >
                {locale === 'id' ? 'Tutup' : 'Close'}
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Modal Void Bill */}
      {voidBillModalOpen && billToVoid && (
        <ModalPortal isOpen={voidBillModalOpen} onClose={() => setVoidBillModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--danger)' }}>
                {locale === 'id' ? 'Otorisasi Pembatalan Tagihan (Void Bill)' : 'Void Vendor Bill Authorization'}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setVoidBillModalOpen(false)}
                disabled={submittingVoidBill}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleVoidBillSubmit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="card" style={{ padding: '12px', background: 'var(--bg-card-hover)', borderLeft: '4px solid var(--danger)' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '4px' }}>
                    {locale === 'id' ? `Faktur: ${billToVoid.invoiceNumber}` : `Bill: ${billToVoid.invoiceNumber}`}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Supplier: <strong>{billToVoid.supplier?.name}</strong> | Total: <strong>{fmtCurrency(billToVoid.totalAmount)}</strong>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '6px' }}>
                    {locale === 'id'
                      ? 'Pembatalan tagihan akan menghapus status hutang supplier dan mengembalikan status PO/penerimaan.'
                      : 'Voiding this bill will cancel supplier debt.'}
                  </div>
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Supervisor / Otorisator *' : 'Supervisor / Authorizer *'}</label>
                  <select
                    className="form-control"
                    value={voidBillSupervisorUserId}
                    onChange={(e) => setVoidBillSupervisorUserId(e.target.value)}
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
                    placeholder={locale === 'id' ? "Masukkan 6 digit PIN" : 'Enter 6-digit PIN'}
                    className="form-control"
                    value={voidBillPin}
                    onChange={(e) => setVoidBillPin(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Alasan Pembatalan Tagihan *' : 'Reason for Voiding *'}</label>
                  <textarea
                    rows={2}
                    className="form-control"
                    placeholder={locale === 'id' ? 'Contoh: Salah input nomor faktur / tagihan ganda' : 'Reason...'}
                    value={voidBillReason}
                    onChange={(e) => setVoidBillReason(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setVoidBillModalOpen(false)}
                  disabled={submittingVoidBill}
                >
                  {locale === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={submittingVoidBill || !voidBillPin.trim() || !voidBillReason.trim()}
                >
                  {submittingVoidBill ? (locale === 'id' ? 'Membatalkan...' : 'Voiding...') : (locale === 'id' ? 'Konfirmasi Void Tagihan' : 'Confirm Void')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Modal Void AP Payment */}
      {voidPaymentModalOpen && allocationToVoid && (
        <ModalPortal isOpen={voidPaymentModalOpen} onClose={() => setVoidPaymentModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--danger)' }}>
                {locale === 'id' ? 'Otorisasi Batal Bayar (Void AP Payment)' : 'Void AP Payment Authorization'}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setVoidPaymentModalOpen(false)}
                disabled={submittingVoidPayment}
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
                    Metode: <strong>{allocationToVoid.paymentMethod?.name || 'Metode Lain'}</strong> | Ref: <strong>{allocationToVoid.referenceNumber || '-'}</strong>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '6px' }}>
                    {locale === 'id'
                      ? 'Pembatalan pembayaran akan mengembalikan sisa hutang ke tagihan vendor dan kartu hutang supplier.'
                      : 'Voiding this payment will restore the outstanding debt balance.'}
                  </div>
                </div>

                <div>
                  <label className="form-label">{locale === 'id' ? 'Supervisor / Otorisator *' : 'Supervisor / Authorizer *'}</label>
                  <select
                    className="form-control"
                    value={voidPaymentSupervisorUserId}
                    onChange={(e) => setVoidPaymentSupervisorUserId(e.target.value)}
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
                    placeholder={locale === 'id' ? "Masukkan 6 digit PIN" : 'Enter 6-digit PIN'}
                    className="form-control"
                    value={voidPaymentPin}
                    onChange={(e) => setVoidPaymentPin(e.target.value)}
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
                    value={voidPaymentReason}
                    onChange={(e) => setVoidPaymentReason(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setVoidPaymentModalOpen(false)}
                  disabled={submittingVoidPayment}
                >
                  {locale === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={submittingVoidPayment || !voidPaymentPin.trim() || !voidPaymentReason.trim()}
                >
                  {submittingVoidPayment ? (locale === 'id' ? 'Membatalkan...' : 'Voiding...') : (locale === 'id' ? 'Konfirmasi Batal Bayar' : 'Confirm Void Payment')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}

export default function VendorBillsPage() {
  return (
    <Suspense fallback={<div style={{ padding: '20px' }}><span className="spinner spinner-sm" /></div>}>
      <VendorBillsContent />
    </Suspense>
  );
}
