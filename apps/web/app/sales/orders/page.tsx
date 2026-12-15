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
import { hardwareManager } from '@/lib/hardware';
import { QuantityWithUomInput } from '@/components/common/QuantityWithUomInput';

interface TaxOption {
  id: string;
  name: string;
  code: string;
  rate: number;
  scope?: string;
  isDefault?: boolean;
}

interface DirectOrderLine {
  productId: string;
  variantId?: string;
  lotId?: string;
  uomId?: string;
  quantity: number | '';
  unitPrice: number | '';
  taxRate: number;
  discountAmount: number | '';
}


interface SalesOrderLineItem {
  id: string;
  productId?: string;
  variantId?: string;
  variant?: { id: string; name?: string; sku?: string; attributeValues?: any[] };
  product?: { id: string; name: string; sku: string; code: string; baseUom?: { name: string; code: string } };
  uom?: { name: string; code?: string };
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  taxAmount: number;
  subtotal: number;
}

interface SalesPaymentItem {
  id: string;
  paymentNumber: string;
  amount: number;
  paymentMethod?: { name: string; type: string };
  referenceNumber?: string;
  status: string;
}

interface SalesOrderItem {
  id: string;
  orderNumber: string;
  status: 'COMPLETED' | 'VOIDED' | 'REFUNDED' | 'DRAFT';
  paymentStatus: 'PAID' | 'PARTIALLY_PAID' | 'UNPAID';
  subtotal?: number;
  discountAmount?: number;
  taxAmount?: number;
  roundingAmount?: number;
  totalAmount: number;
  paidAmount: number;
  changeAmount: number;
  voucherCode?: string | null;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountAmount?: number;
  createdAt: string;
  ratingScore?: number | null;
  ratingFeedback?: string | null;
  ratingTags?: string | null;
  ratingCreatedAt?: string | null;
  outlet?: { id: string; name: string };
  register?: { id: string; name: string };
  cashier?: { id: string; displayName?: string; email: string };
  customer?: { id: string; name: string; phone?: string };
  notes?: string | null;
  lines?: SalesOrderLineItem[];
  payments?: SalesPaymentItem[];
  returns?: any[];
  invoices?: {
    id: string;
    invoiceNumber: string;
    totalAmount?: number;
    paidAmount?: number;
    outstandingAmount: number;
    dueDate?: string | null;
    invoiceDate?: string | null;
    status: string;
  }[];
  orderType?: 'POS_DIRECT' | 'TOP_CREDIT' | 'DIRECT_SALE';
  salesChannel?: { id: string; name: string; code?: string; channelType?: string };
}

export const isTopOrder = (o?: any) => {
  if (!o) return false;
  // 1. Direct database field check (Source of Truth)
  if (o.orderType === 'TOP_CREDIT') return true;
  if (o.orderType === 'POS_DIRECT' || o.orderType === 'DIRECT_SALE') return false;

  // 2. Fallback check for notes (e.g. 'Pesanan Penjualan TOP', 'NET_30', 'TEMPO', 'B2B')
  const notesUpper = String(o.notes || '').toUpperCase();
  if (notesUpper.includes('TOP') || notesUpper.includes('TEMPO') || notesUpper.includes('NET_') || notesUpper.includes('B2B')) {
    return true;
  }

  // 3. Fallback check for sales channel: WHOLESALE or B2B sales channels
  if (o.salesChannel?.channelType === 'WHOLESALE' || o.salesChannel?.code === 'WHOLESALE' || o.salesChannel?.code === 'B2B') {
    return true;
  }

  // 4. Fallback: customer has payment term and order has no instant cashier payments
  const hasInstantPayment = Array.isArray(o.payments) && o.payments.some((p: any) => p.status !== 'VOIDED' && Number(p.amount) > 0);
  if (o.customer?.paymentTerm && !hasInstantPayment && (!o.invoices || o.invoices.length === 0 || o.invoices.some((inv: any) => inv.dueDate && inv.status !== 'PAID'))) {
    return true;
  }

  return false;
};

function SalesOrdersContent() {
  const { locale, t } = useI18n();
  const { toast } = useToast();
  const { activeOutlet, activeWarehouse } = useAuth();
  const [orders, setOrders] = useState<SalesOrderItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [sourceTab, setSourceTab] = useState<'ALL' | 'POS' | 'TOP'>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Detail Modal
  const [selectedOrder, setSelectedOrder] = useState<SalesOrderItem | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);


  // Reprint / Print Receipt Modal
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [receiptData, setReceiptData] = useState<any | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);

  // Supervisor list for PIN authorization
  const [supervisors, setSupervisors] = useState<any[]>([]);

  // Void Modal
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidSupervisorPin, setVoidSupervisorPin] = useState('');
  const [voidSupervisorUserId, setVoidSupervisorUserId] = useState('');
  const [voiding, setVoiding] = useState(false);

  // Return Modal
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [returnSupervisorPin, setReturnSupervisorPin] = useState('');
  const [returnSupervisorUserId, setReturnSupervisorUserId] = useState('');
  const [returnLines, setReturnLines] = useState<Record<string, number>>({});
  const [refundMethod, setRefundMethod] = useState<string>('CREDIT_NOTE');
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [returning, setReturning] = useState(false);

  // Direct Order Creation Modal State
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [productLotsMap, setProductLotsMap] = useState<Record<string, any[]>>({});
  const [productPolicyMap, setProductPolicyMap] = useState<Record<string, string>>({});
  const [warehouseStockMap, setWarehouseStockMap] = useState<Record<string, number>>({});
  const [formOutletId, setFormOutletId] = useState('');
  const [formWarehouseId, setFormWarehouseId] = useState('');
  const [formCustomerId, setFormCustomerId] = useState('');
  const [formOrderMode, setFormOrderMode] = useState<'TOP_ORDER' | 'DIRECT_CASH'>('TOP_ORDER');
  const [formTOP, setFormTOP] = useState('NET_30');
  const [formOrderNotes, setFormOrderNotes] = useState('');
  const [formLines, setFormLines] = useState<DirectOrderLine[]>([
    { productId: '', variantId: '', quantity: 1, unitPrice: 0, taxRate: 11, discountAmount: 0 },
  ]);
  const [taxes, setTaxes] = useState<TaxOption[]>([]);
  const [submittingDirectOrder, setSubmittingDirectOrder] = useState(false);

  // ANM-34: Otorisasi TOP (kebijakan topTransaction / override limit kredit)
  const [topAuthOpen, setTopAuthOpen] = useState(false);
  const [topAuthPayload, setTopAuthPayload] = useState<Record<string, any> | null>(null);
  const [topAuthInfo, setTopAuthInfo] = useState<any>(null);
  const [topAuthMessage, setTopAuthMessage] = useState('');
  const [topAuthPin, setTopAuthPin] = useState('');
  const [topAuthSubmitting, setTopAuthSubmitting] = useState(false);



  const showNotification = (type: 'success' | 'error', message: string) => {
    if (type === 'success') toast.success(message);
    else toast.error(message);
  };

  const handleDirectPrintReceipt = async () => {
    if (!receiptData) {
      window.print();
      return;
    }
    const isCash = receiptData.payments?.some((p: any) => p.method?.toLowerCase().includes('cash') || p.method?.toLowerCase().includes('tunai'));
    try {
      const res = await hardwareManager.printReceipt({
        storeName: receiptData.header?.outletName || activeOutlet?.name || 'RjPOS Store',
        outletName: receiptData.header?.outletName,
        address: receiptData.header?.address,
        phone: receiptData.header?.phone,
        taxId: receiptData.header?.taxId,
        orderNumber: receiptData.header?.orderNumber || receiptData.header?.invoiceNumber || 'ORDER',
        date: receiptData.header?.date || new Date().toLocaleString(),
        cashierName: receiptData.header?.cashier || 'Kasir',
        customerName: receiptData.header?.customer,
        isReprint: true,
        copyLabel: receiptData.metadata?.copyLabel || 'REPRINT',
        items: (receiptData.items || []).map((i: any) => ({
          name: i.name,
          qty: i.qty,
          unitPrice: i.price,
          subtotal: i.total,
          discount: i.discount,
        })),
        subtotal: receiptData.totals?.subtotal || 0,
        discountTotal: receiptData.totals?.discountTotal || 0,
        taxAmount: receiptData.totals?.taxAmount || 0,
        grandTotal: receiptData.totals?.grandTotal || 0,
        payments: (receiptData.payments || []).map((p: any) => ({
          method: p.method,
          amount: p.amount,
          reference: p.referenceNumber,
        })),
        changeAmount: receiptData.totals?.changeAmount || 0,
      }, isCash);

      if (!res.usedFallback && res.success) {
        showNotification('success', locale === 'id' ? 'Struk dicetak langsung ke Thermal Printer!' : 'Receipt printed to Thermal Printer!');
      }
    } catch {
      window.print();
    }
  };

  const salesTaxes = taxes.filter(
    (tax) => !tax.scope || tax.scope === 'SALES' || tax.scope === 'BOTH',
  );
  const defaultSalesTax = salesTaxes.find((tax) => tax.isDefault);

  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [selectedReturn, setSelectedReturn] = useState<any | null>(null);
  const [returnDetailModalOpen, setReturnDetailModalOpen] = useState(false);
  const latestReqIdRef = useRef(0);

  const loadOrders = async () => {
    const reqId = ++latestReqIdRef.current;
    try {
      setLoading(true);
      const [res, pmRes] = await Promise.all([
        api.get<SalesOrderItem[]>('/pos/orders'),
        api.get<any[]>('/company/payment-methods').catch(() => []),
      ]);
      if (reqId === latestReqIdRef.current) {
        setOrders(Array.isArray(res) ? res : (res as any)?.data || []);
        const pms = Array.isArray(pmRes) ? pmRes : (pmRes as any)?.data || [];
        setPaymentMethods(pms);
        if (pms.length > 0 && refundMethod === 'CREDIT_NOTE') {
          // Keep CREDIT_NOTE or set default cash payment method if preferred
        }
      }
    } catch (err: any) {
      if (reqId === latestReqIdRef.current) {
        console.warn('Failed loading sales orders:', err);
      }
    } finally {
      if (reqId === latestReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  const loadReturns = async () => {
    try {
      const res = await api.get<any[]>('/pos/returns');
      setReturnsList(Array.isArray(res) ? res : (res as any)?.data || []);
    } catch (err: any) {
      console.warn('Failed loading sales returns:', err);
    }
  };

  const loadSupervisors = async () => {
    try {
      const res: any = await api.get('/company/supervisors');
      setSupervisors(Array.isArray(res) ? res : res?.data || []);
    } catch (err: any) {
      console.warn('Failed loading supervisors:', err);
    }
  };

  useEffect(() => {
    loadOrders();
    loadReturns();
    loadSupervisors();
  }, []);

  useEffect(() => {
    const handleOutletChanged = () => {
      // Auto reset modals and close drafts on outlet change
      setCreateModalOpen(false);
      setDetailModalOpen(false);
      setReceiptModalOpen(false);
      setVoidModalOpen(false);
      setReturnModalOpen(false);
      setReturnDetailModalOpen(false);
      setSelectedOrder(null);
      loadOrders();
      loadReturns();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const openCreateModal = async () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showNotification('error', locale === 'id' ? 'Silakan pilih cabang outlet spesifik pada header (bukan Semua Outlet) sebelum membuat pesanan penjualan direct.' : 'Please select a specific outlet branch in header before creating direct sales orders.');
      return;
    }
    setCreateModalOpen(true);
    try {
      const [outs, whs, custs, prods, taxesRes] = await Promise.all([
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<any[]>('/company/warehouses').catch(() => []),
        api.get<any>('/contacts/customers?limit=500').catch(() => []),
        api.get<{ items: any[] }>('/catalog/products?limit=500&canBeSold=true').catch(() => ({ items: [] })),
        api.get<TaxOption[]>('/company/taxes').catch(() => []),
      ]);
      const outList = Array.isArray(outs) ? outs : (outs as any)?.data || [];
      const whList = Array.isArray(whs) ? whs : (whs as any)?.data || [];
      const whMap = new Map<string, any>();
      outList.forEach((o: any) => {
        if (Array.isArray(o.warehouses)) {
          o.warehouses.forEach((w: any) => whMap.set(w.id, { ...w, outletId: w.outletId || o.id }));
        }
      });
      whList.forEach((w: any) => whMap.set(w.id, w));
      const allWh = Array.from(whMap.values());

      const custList = Array.isArray(custs) ? custs : (custs as any)?.data || (custs as any)?.items || [];
      const prodList = (prods as any)?.items || (Array.isArray(prods) ? prods : (prods as any)?.data || []);
      const taxList = Array.isArray(taxesRes) ? taxesRes : (taxesRes as any)?.data || [];

      setOutlets(outList);
      setWarehouses(allWh);
      setCustomers(custList);
      setProducts(prodList);
      setTaxes(taxList);

      const targetOutletId = activeOutlet?.id && activeOutlet.id !== 'ALL' ? activeOutlet.id : (outList[0]?.id || '');
      setFormOutletId(targetOutletId);

      const availableWh = allWh.filter((w: any) => !targetOutletId || (w.outletId || w.outlet?.id) === targetOutletId);
      const targetWhId = (activeWarehouse?.id && availableWh.some((w: any) => w.id === activeWarehouse.id))
        ? activeWarehouse.id
        : (availableWh[0]?.id || '');
      setFormWarehouseId(targetWhId);
    } catch (e) {
      console.error('Error loading dropdowns:', e);
    }
  };

  const loadLotsForProduct = async (productId: string, warehouseId?: string, variantId?: string) => {
    if (!productId) return;
    try {
      const targetWhId = warehouseId || formWarehouseId;
      const q = variantId ? `?variantId=${variantId}` : '';
      const res = await api.get<any>(`/inventory/products/${productId}/warehouses-stock${q}`);
      const whList: any[] = Array.isArray(res) ? res : (res?.warehouses || []);
      const wh = whList.find((w: any) => (w.warehouseId || w.id) === targetWhId) || whList[0];
      const lots = wh?.lots || [];
      const key = variantId ? `${productId}_${variantId}` : productId;
      setProductLotsMap((prev) => ({ ...prev, [productId]: lots, [key]: lots }));
      setProductPolicyMap((prev) => ({ ...prev, [productId]: wh?.allocationPolicy ?? 'FIFO', [key]: wh?.allocationPolicy ?? 'FIFO' }));

      if (wh) {
        const avail = Number(wh.qtyAvailable ?? wh.available ?? wh.qtyOnHand ?? wh.onHand ?? 0);
        setWarehouseStockMap((prev) => ({
          ...prev,
          ...(variantId ? { [`${productId}_${variantId}`]: avail, [variantId]: avail } : { [productId]: avail }),
        }));
      }
    } catch {
      setProductLotsMap((prev) => ({ ...prev, [productId]: [] }));
    }
  };

  const handleProductChange = (index: number, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    const price = Number((prod as any)?.baseSellingPrice ?? (prod as any)?.sellingPrice ?? (prod as any)?.price ?? (prod as any)?.sellPrice ?? 0);
    loadLotsForProduct(productId, formWarehouseId);
    const updated = [...formLines];
    if (updated[index]) {
      updated[index].productId = productId;
      updated[index].variantId = '';
      updated[index].lotId = '';
      updated[index].uomId = (prod as any)?.baseUomId || (prod as any)?.baseUom?.id || '';
      updated[index].unitPrice = price;
      // Pajak jual diambil dari master produk; bila tidak diatur, pakai pajak jual default organisasi
      const productTaxIds: string[] = Array.isArray((prod as any)?.salesTaxIds) ? (prod as any).salesTaxIds : [];
      const productTaxes = taxes.filter((tax) => productTaxIds.includes(tax.id));
      if (productTaxes.length > 0) {
        updated[index].taxRate = productTaxes.reduce((sum, tax) => sum + Number(tax.rate || 0), 0);
      } else if (defaultSalesTax) {
        updated[index].taxRate = Number(defaultSalesTax.rate);
      }
    }
    setFormLines(updated);
  };

  const handleVariantChange = (index: number, variantId: string) => {
    const updated = [...formLines];
    const line = updated[index];
    if (!line) return;
    line.variantId = variantId;
    line.lotId = '';
    const prod = products.find((p) => p.id === line.productId);
    if (prod && variantId) {
      loadLotsForProduct(line.productId, formWarehouseId, variantId);
      const variant = prod.variants?.find((v: any) => v.id === variantId);
      if (variant) {
        const vPrice = Number(variant.price ?? variant.finalPrice ?? variant.sellingPrice ?? variant.baseSellingPrice ?? prod.baseSellingPrice ?? prod.sellingPrice ?? prod.price ?? 0);
        if (vPrice > 0) {
          line.unitPrice = vPrice;
        }
      }
    }
    setFormLines(updated);
  };

  const calculateDirectTotal = () => {
    let grossSubtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    for (const l of formLines) {
      const qty = Number(l.quantity) || 0;
      const price = Number(l.unitPrice) || 0;
      const disc = Number(l.discountAmount) || 0;
      const lineGross = qty * price;
      const lineSub = Math.max(0, lineGross - disc);
      const lineTax = l.taxRate ? (lineSub * Number(l.taxRate)) / 100 : 0;
      grossSubtotal += lineGross;
      totalDiscount += disc;
      totalTax += lineTax;
    }
    const netSubtotal = Math.max(0, grossSubtotal - totalDiscount);
    const total = netSubtotal + totalTax;
    return { grossSubtotal, totalDiscount, netSubtotal, totalTax, total };
  };

  const handleCreateDirectOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formOutletId || !formWarehouseId) {
      showNotification('error', locale === 'id' ? 'Pilih Outlet dan Gudang terlebih dahulu' : 'Please select Outlet and Warehouse first');
      return;
    }

    const missingVariantLine = formLines.find((l) => {
      if (!l.productId || Number(l.quantity) <= 0) return false;
      const p = products.find((prod) => prod.id === l.productId);
      return p?.hasVariants && p?.variants && p.variants.length > 0 && !l.variantId;
    });
    if (missingVariantLine) {
      const prod = products.find((p) => p.id === missingVariantLine.productId);
      showNotification('error', locale === 'id' ? `Harap pilih varian untuk produk "${prod?.name || 'terpilih'}". Produk dengan varian wajib memilih varian.` : `Please select variant for "${prod?.name || 'selected'}".`);
      return;
    }

    const validLines = formLines
      .filter((l) => l.productId && Number(l.quantity) > 0)
      .map((l) => {
        const prod = products.find((p) => p.id === l.productId);
        return {
          productId: l.productId,
          variantId: l.variantId || undefined,
          lotId: l.lotId || undefined,
          uomId: l.uomId || (prod as any)?.baseUomId || (prod as any)?.uomId || (prod as any)?.baseUom?.id || undefined,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice) || 0,
          taxRate: Number(l.taxRate) || 0,
          discountAmount: Number(l.discountAmount) || 0,
        };
      });

    if (validLines.length === 0) {
      showNotification('error', locale === 'id' ? 'Tambahkan minimal 1 barang penjualan dengan quantity > 0' : 'Add at least 1 sales item with quantity > 0');
      return;
    }

    setSubmittingDirectOrder(true);
    try {
      const totals = calculateDirectTotal();
      if (formCustomerId) {
        const cust = customers.find((c) => c.id === formCustomerId);
        if (cust?.status === 'BLOCKED') {
          showNotification('error', (locale === 'id' ? `Pelanggan "${cust.name}" sedang DIBLOKIR (BLOCKED). Tidak dapat membuat transaksi pesanan penjualan.` : `Customer "${cust.name}" is BLOCKED. Cannot create a sales order transaction.`));
          setSubmittingDirectOrder(false);
          return;
        }
      }
      if (formOrderMode === 'TOP_ORDER') {
        if (!formCustomerId) {
          showNotification('error', locale === 'id' ? 'Pilih Pelanggan untuk Pesanan Penjualan TOP' : 'Please select Customer for TOP Sales Order');
          setSubmittingDirectOrder(false);
          return;
        }
        const topPayload = {
          outletId: formOutletId,
          warehouseId: formWarehouseId,
          customerId: formCustomerId,
          termsOfPayment: formTOP,
          notes: formOrderNotes || `Pesanan Penjualan TOP (${formTOP})`,
          lines: validLines,
        };
        try {
          await api.post('/pos/orders/create', topPayload);
        } catch (err: any) {
          if (err?.statusCode === 403 && err?.details?.error === 'TOP_APPROVAL_REQUIRED') {
            await openTopAuthorization(topPayload, totals.total, err.message);
            return;
          }
          throw err;
        }
        showNotification('success', locale === 'id' ? 'Pesanan Penjualan TOP berhasil dibuat! Pesanan siap dikonsolidasikan & difakturkan pada menu Faktur Penjualan.' : 'TOP Sales Order created successfully! Ready for invoicing.');
      } else {
        await api.post('/pos/invoices', {
          outletId: formOutletId,
          warehouseId: formWarehouseId,
          customerId: formCustomerId || undefined,
          termsOfPayment: 'CASH',
          paidAmount: totals.total,
          notes: formOrderNotes || (locale === 'id' ? 'Penjualan Direct Tunai (Lunas)' : 'Direct Cash Sale (Paid)'),
          lines: validLines,
        });
        showNotification('success', locale === 'id' ? 'Penjualan direct tunai & faktur lunas berhasil diterbitkan!' : 'Direct sale & paid invoice generated successfully!');
      }

      await resetDirectOrderForm();

    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memproses pesanan penjualan' : 'Failed to process sales order'));
    } finally {
      setSubmittingDirectOrder(false);
    }

  };

  const resetDirectOrderForm = async () => {
    setCreateModalOpen(false);
    setFormLines([{ productId: '', variantId: '', quantity: 1, unitPrice: 0, taxRate: defaultSalesTax ? Number(defaultSalesTax.rate) : 11, discountAmount: 0 }]);
    setFormOrderNotes('');
    await loadOrders();
  };

  // ANM-34: buka modal PIN otorisasi TOP; info limit kredit diambil dari /finance/credit-check (bila diizinkan).
  const openTopAuthorization = async (payload: Record<string, any>, amount: number, message: string) => {
    setTopAuthPayload(payload);
    setTopAuthMessage(message);
    setTopAuthPin('');
    setTopAuthInfo(null);
    setTopAuthOpen(true);
    try {
      const info = await api.post<any>('/finance/credit-check', {
        customerId: payload.customerId,
        amount,
        outletId: payload.outletId,
      });
      setTopAuthInfo(info);
    } catch {
      // Ringkasan limit hanya informasi; modal tetap bisa dipakai tanpa izin customer.view.
    }
  };

  const handleSubmitTopAuthorization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topAuthPayload) return;
    if (topAuthPin.trim().length < 4) {
      setTopAuthMessage(locale === 'id' ? 'Masukkan PIN approver (minimal 4 digit).' : 'Enter the approver PIN (at least 4 digits).');
      return;
    }
    setTopAuthSubmitting(true);
    try {
      await api.post('/pos/orders/create', { ...topAuthPayload, supervisorPin: topAuthPin.trim() });
      setTopAuthOpen(false);
      setTopAuthPayload(null);
      setTopAuthPin('');
      showNotification('success', locale === 'id' ? 'Pesanan Penjualan TOP berhasil dibuat dengan otorisasi approver.' : 'TOP Sales Order created with approver authorization.');
      await resetDirectOrderForm();
    } catch (err: any) {
      setTopAuthPin('');
      if (err?.statusCode === 403 && err?.details?.error === 'TOP_APPROVAL_REQUIRED') {
        setTopAuthMessage(err.message);
      } else {
        setTopAuthOpen(false);
        showNotification('error', err.message || (locale === 'id' ? 'Gagal memproses pesanan penjualan' : 'Failed to process sales order'));
      }
    } finally {
      setTopAuthSubmitting(false);
    }
  };

  const openDetail = async (orderId: string) => {
    setDetailLoading(true);
    setDetailModalOpen(true);
    try {
      const full = await api.get<SalesOrderItem>(`/pos/orders/${orderId}`);
      const relatedReturns = returnsList.filter((r) => r.salesOrderId === orderId || r.salesOrder?.id === orderId);
      if ((!full.returns || full.returns.length === 0) && relatedReturns.length > 0) {
        full.returns = relatedReturns;
      }
      setSelectedOrder(full);
      const initialReturns: Record<string, number> = {};
      if (full.lines) {
        for (const l of full.lines) {
          const lineProdId = l.productId || l.product?.id;
          let returnedQty = 0;
          if (full.returns) {
            for (const ret of full.returns) {
              if (ret.lines) {
                for (const rl of ret.lines) {
                  if ((lineProdId && rl.productId === lineProdId) || rl.salesOrderLineId === l.id) {
                    returnedQty += rl.quantity || 0;
                  }
                }
              }
            }
          }
          const remainingQty = Math.max(0, l.quantity - returnedQty);
          initialReturns[l.id] = remainingQty;
        }
      }
      setReturnLines(initialReturns);
    } catch {
      // fallback
    } finally {
      setDetailLoading(false);
    }
  };

  const openVoidForOrder = async (orderId: string) => {
    try {
      const full = await api.get<SalesOrderItem>(`/pos/orders/${orderId}`);
      const relatedReturns = returnsList.filter((r) => r.salesOrderId === orderId || r.salesOrder?.id === orderId);
      if (
        full.status === 'VOIDED' ||
        full.status === 'REFUNDED' ||
        (full.returns && full.returns.length > 0) ||
        relatedReturns.length > 0
      ) {
        showNotification('error', locale === 'id' ? 'Transaksi yang telah memiliki riwayat retur atau status REFUNDED / VOIDED tidak dapat dibatalkan (VOID).' : 'Orders with return history or REFUNDED/VOIDED status cannot be voided.');
        return;
      }
      setSelectedOrder(full);
      setVoidModalOpen(true);
    } catch {
      showNotification('error', (locale === 'id' ? 'Gagal memuat detail transaksi untuk void' : 'Failed to load transaction details for void'));
    }
  };

  const openReceipt = async (orderId: string) => {
    setReceiptLoading(true);
    setReceiptModalOpen(true);
    try {
      const rec = await api.get<any>(`/pos/orders/${orderId}/receipt`);
      setReceiptData(rec);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat struk kasir' : 'Failed to load receipt'));
    } finally {
      setReceiptLoading(false);
    }
  };

  const handleVoidOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    if (!voidSupervisorPin.trim() || !voidReason.trim()) {
      showNotification('error', (locale === 'id' ? 'PIN Supervisor dan Alasan Void wajib diisi' : 'Supervisor PIN and Void Reason are required'));
      return;
    }
    if (supervisors.length > 0 && !voidSupervisorUserId) {
      showNotification('error', locale === 'id' ? 'Pilih User Supervisor yang memberikan otorisasi' : 'Select Authorizing Supervisor');
      return;
    }
    setVoiding(true);
    try {
      await api.post('/pos/orders/void', {
        salesOrderId: selectedOrder.id,
        reason: voidReason,
        supervisorPin: voidSupervisorPin,
        supervisorUserId: voidSupervisorUserId || undefined,
      });
      showNotification('success', (locale === 'id' ? `Transaksi #${selectedOrder.orderNumber} berhasil dibatalkan (VOID). Stok telah dikembalikan.` : `Transaction #${selectedOrder.orderNumber} voided (VOID). Stock has been returned.`));
      setVoidModalOpen(false);
      setDetailModalOpen(false);
      setSelectedOrder(null);
      await Promise.all([loadOrders(), loadReturns()]);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal melakukan pembatalan transaksi' : 'Failed to void transaction'));
    } finally {
      setVoiding(false);
    }
  };

  const handleReturnOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;

    const linesToReturn = Object.entries(returnLines)
      .filter(([_, qty]) => qty > 0)
      .map(([salesOrderLineId, quantity]) => ({ salesOrderLineId, quantity }));

    if (linesToReturn.length === 0) {
      showNotification('error', locale === 'id' ? 'Pilih minimal 1 barang dengan jumlah retur > 0' : 'Select at least 1 item with return qty > 0');
      return;
    }

    if (!returnReason.trim() || !returnSupervisorPin.trim()) {
      showNotification('error', locale === 'id' ? 'Alasan Retur dan PIN Supervisor wajib diisi' : 'Return Reason and Supervisor PIN are required');
      return;
    }

    if (supervisors.length > 0 && !returnSupervisorUserId) {
      showNotification('error', locale === 'id' ? 'Pilih User Supervisor yang memberikan otorisasi' : 'Select Authorizing Supervisor');
      return;
    }

    setReturning(true);
    try {
      const isCreditNote = refundMethod === 'CREDIT_NOTE';
      const selectedPm = paymentMethods.find((pm) => pm.id === refundMethod);
      const res: any = await api.post('/pos/orders/return', {
        salesOrderId: selectedOrder.id,
        reason: returnReason,
        supervisorPin: returnSupervisorPin,
        supervisorUserId: returnSupervisorUserId || undefined,
        refundAsCreditNote: isCreditNote,
        refundPaymentMethodId: !isCreditNote && selectedPm ? selectedPm.id : undefined,
        lines: linesToReturn,
      });

      let msg = `Retur penjualan #${res.returnNumber} berhasil diproses. Stok barang telah dikembalikan.`;
      if (res.creditNoteNumber) {
        msg += ` Nota Kredit #${res.creditNoteNumber} berhasil dibuat untuk saldo kredit pelanggan.`;
      }
      showNotification('success', msg);
      setReturnModalOpen(false);
      setDetailModalOpen(false);
      setSelectedOrder(null);
      await Promise.all([loadOrders(), loadReturns()]);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memproses retur penjualan' : 'Failed to process sales return'));
    } finally {
      setReturning(false);
    }
  };

  const fmtCurrency = (v: any) => {
    const num = Number(v);
    const safe = isNaN(num) ? 0 : num;
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    })
      .format(safe)
      .replace(/\u00a0/g, ' ');
  };
  const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '-';

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, sourceTab]);

  // Source filtered lists

  const posOrders = orders.filter((o) => !isTopOrder(o));
  const topOrders = orders.filter((o) => isTopOrder(o));

  const totalSalesVolume = orders.reduce((s, o) => {
    if (o.status === 'VOIDED') return s;
    const orderRefund = o.returns?.reduce((sum: number, r: any) => sum + Number(r.refundAmount || r.totalAmount || 0), 0) || 0;
    const netTotal = Math.max(0, Number(o.totalAmount || 0) - orderRefund);
    return s + netTotal;
  }, 0);

  const posSalesVolume = posOrders.reduce((s, o) => {
    if (o.status === 'VOIDED') return s;
    const orderRefund = o.returns?.reduce((sum: number, r: any) => sum + Number(r.refundAmount || r.totalAmount || 0), 0) || 0;
    return s + Math.max(0, Number(o.totalAmount || 0) - orderRefund);
  }, 0);

  const topSalesVolume = topOrders.reduce((s, o) => {
    if (o.status === 'VOIDED') return s;
    const orderRefund = o.returns?.reduce((sum: number, r: any) => sum + Number(r.refundAmount || r.totalAmount || 0), 0) || 0;
    return s + Math.max(0, Number(o.totalAmount || 0) - orderRefund);
  }, 0);

  const topUninvoicedCount = topOrders.filter((o) => o.status !== 'VOIDED' && (!o.invoices || o.invoices.filter((i) => i.status !== 'VOIDED').length === 0)).length;

  const filteredOrders = orders.filter((o) => {
    const top = isTopOrder(o);
    const activeInvoices = o.invoices?.filter((i) => i.status !== 'VOIDED') || [];
    if (sourceTab === 'POS' && top) return false;
    if (sourceTab === 'TOP' && !top) return false;

    if (statusFilter === 'UNINVOICED') {
      if (!top || o.status === 'VOIDED' || activeInvoices.length > 0) return false;
    } else if (statusFilter === 'INVOICED') {
      if (!top || activeInvoices.length === 0) return false;
    } else if (statusFilter !== 'ALL' && o.status !== statusFilter) {
      return false;
    }
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      o.orderNumber.toLowerCase().includes(q) ||
      o.customer?.name?.toLowerCase().includes(q) ||
      o.cashier?.displayName?.toLowerCase().includes(q) ||
      o.outlet?.name?.toLowerCase().includes(q)
    );
  });

  const paginatedOrders = filteredOrders.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

      {/* Header */}
      <div className="page-header-container">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', fontSize: '13px', color: 'var(--text-muted)' }}>
            <span>{t('nav.cashierSales')}</span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{t('sales.ordersTitle')}</span>
          </div>
          <h1 style={{ fontSize: '24px', marginBottom: '6px' }}>{t('sales.ordersTitle')}</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
            {locale === 'id'
              ? 'Daftar semua pesanan penjualan, terpisah antara Pesanan Kredit Pelanggan TOP dan Penjualan Langsung Kasir POS.'
              : t('sales.ordersSubtitle')}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px' }}>
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            {locale === 'id' ? 'Buat Order Baru (TOP / Direct)' : 'New Sales Order (TOP / Direct)'}
          </button>
          <Link href="/pos" className="btn btn-secondary">
            {t('sales.openPos')}
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <StatGrid>
        <StatCard
          label={locale === 'id' ? 'Total Omset Bersih' : t('sales.kpiTotalRevenue')}
          value={fmtCurrency(totalSalesVolume)}
          hint={locale === 'id' ? `${orders.filter((o) => o.status !== 'VOIDED').length} transaksi aktif` : t('sales.kpiTotalRevenueDesc')}
        />
        <StatCard
          label={locale === 'id' ? 'Kasir POS & Direct' : 'POS & Direct Sales'}
          value={fmtCurrency(posSalesVolume)}
          hint={locale === 'id' ? `${posOrders.length} transaksi kasir` : `${posOrders.length} POS orders`}
        />
        <StatCard
          label={locale === 'id' ? 'Order TOP (B2B Kredit)' : 'TOP Credit Orders'}
          value={fmtCurrency(topSalesVolume)}
          tone={topUninvoicedCount > 0 ? 'warning' : 'neutral'}
          hint={locale === 'id' ? `${topOrders.length} order (${topUninvoicedCount} siap faktur)` : `${topOrders.length} orders (${topUninvoicedCount} uninvoiced)`}
        />
        <StatCard
          label={locale === 'id' ? 'Void & Retur' : 'Void & Returns'}
          value={`${orders.filter((o) => o.status === 'VOIDED').length} Void / ${orders.filter((o) => o.status === 'REFUNDED' || (o.returns && o.returns.length > 0)).length} ${locale === 'id' ? 'Retur' : 'Returns'}`}
          hint={locale === 'id' ? 'Transaksi batal & retur' : 'Voided & refunded orders'}
        />
      </StatGrid>

      {/* Filter Bar with Source Tabs */}
      <div className="card" style={{ padding: '16px' }}>
        {/* Source Segmented Control */}
        <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px', marginBottom: '14px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${sourceTab === 'ALL' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ borderRadius: 'var(--radius-full)', padding: '6px 16px', fontWeight: 600 }}
            onClick={() => {
              setSourceTab('ALL');
              setStatusFilter('ALL');
            }}
          >
            {locale === 'id' ? 'Semua Pesanan' : 'All Orders'} ({orders.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${sourceTab === 'POS' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ borderRadius: 'var(--radius-full)', padding: '6px 16px', fontWeight: 600 }}
            onClick={() => {
              setSourceTab('POS');
              setStatusFilter('ALL');
            }}
          >
            {locale === 'id' ? 'Kasir POS & Direct' : 'POS & Direct'} ({posOrders.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${sourceTab === 'TOP' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ borderRadius: 'var(--radius-full)', padding: '6px 16px', fontWeight: 600 }}
            onClick={() => {
              setSourceTab('TOP');
              setStatusFilter('ALL');
            }}
          >
            {locale === 'id' ? 'Order TOP / B2B Kredit' : 'TOP Credit Orders'} ({topOrders.length})
            {topUninvoicedCount > 0 && (
              <span style={{ marginLeft: '6px', background: 'var(--color-warning)', color: '#fff', fontSize: '10px', padding: '2px 7px', borderRadius: '10px', fontWeight: 700 }}>
                {topUninvoicedCount} {locale === 'id' ? 'Siap Faktur' : 'Ready'}
              </span>
            )}
          </button>
        </div>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="form-control"
            placeholder={t('sales.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: '350px' }}
          />

          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            {sourceTab === 'TOP'
              ? ['ALL', 'UNINVOICED', 'INVOICED', 'VOIDED'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-ghost'}`}
                    style={{ border: statusFilter === st ? 'none' : '1px solid var(--border-color)' }}
                    onClick={() => setStatusFilter(st)}
                  >
                    {st === 'ALL'
                      ? (locale === 'id' ? 'Semua Order TOP' : 'All TOP Orders')
                      : st === 'UNINVOICED'
                      ? `${locale === 'id' ? 'Siap Difakturkan' : 'Uninvoiced'} (${topUninvoicedCount})`
                      : st === 'INVOICED'
                      ? `${locale === 'id' ? 'Sudah Difakturkan' : 'Invoiced'}`
                      : (locale === 'id' ? 'Dibatalkan (Void)' : 'Voided')}
                  </button>
                ))
              : sourceTab === 'POS'
              ? ['ALL', 'COMPLETED', 'VOIDED', 'REFUNDED'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-ghost'}`}
                    style={{ border: statusFilter === st ? 'none' : '1px solid var(--border-color)' }}
                    onClick={() => setStatusFilter(st)}
                  >
                    {st === 'ALL'
                      ? (locale === 'id' ? 'Semua POS' : 'All POS')
                      : st === 'COMPLETED'
                      ? (locale === 'id' ? 'Selesai (Lunas)' : 'Completed')
                      : st === 'VOIDED'
                      ? (locale === 'id' ? 'Dibatalkan (Void)' : 'Voided')
                      : (locale === 'id' ? 'Diretur' : 'Refunded')}
                  </button>
                ))
              : ['ALL', 'UNINVOICED', 'INVOICED', 'COMPLETED', 'VOIDED', 'REFUNDED'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-ghost'}`}
                    style={{ border: statusFilter === st ? 'none' : '1px solid var(--border-color)' }}
                    onClick={() => setStatusFilter(st)}
                  >
                    {st === 'ALL'
                      ? t('sales.allStatuses')
                      : st === 'UNINVOICED'
                      ? `${locale === 'id' ? 'Siap Difakturkan (TOP)' : 'Uninvoiced (TOP)'}`
                      : st === 'INVOICED'
                      ? `${locale === 'id' ? 'Sudah Difakturkan (TOP)' : 'Invoiced (TOP)'}`
                      : st}
                  </button>
                ))}
          </div>

          <span style={{ fontSize: '13px', color: 'var(--text-muted)', marginLeft: 'auto' }}>
            {locale === 'id' ? `Menampilkan ${filteredOrders.length} transaksi` : `Showing ${filteredOrders.length} transactions`}
          </span>
        </div>
      </div>

      {/* Orders Table */}
      <div className="card">
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('sales.orderNumber')}</th>
                <th>{t('sales.orderDate')}</th>
                <th>{t('sales.customer')}</th>
                <th>{t('sales.paymentMethod')}</th>
                <th>{t('common.status')}</th>
                <th style={{ textAlign: 'right' }}>{t('sales.totalAmount')}</th>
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
              ) : filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    {t('sales.noOrders')}
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((o) => {
                  const isTop = isTopOrder(o);
                  const orderReturns = (o.returns && o.returns.length > 0)
                    ? o.returns
                    : returnsList.filter((r) => r.salesOrderId === o.id || r.salesOrder?.id === o.id);
                  const hasReturns = orderReturns.length > 0;
                  const totalReturnedQty = orderReturns.reduce((sum: number, r: any) => sum + (r.lines ? r.lines.reduce((s: number, l: any) => s + (Number(l.quantity) || 0), 0) : 0), 0);
                  const totalOrderedQty = (o.lines || []).reduce((s: number, l: any) => s + (Number(l.quantity) || 0), 0);
                  const isFullyReturned = o.status === 'REFUNDED' || (totalOrderedQty > 0 && totalReturnedQty >= totalOrderedQty) || (hasReturns && totalReturnedQty === 0 && totalOrderedQty === 0);
                  const isPartiallyReturned = !isFullyReturned && (totalReturnedQty > 0 || hasReturns);

                  return (
                  <tr key={o.id}>
                    <td>
                      <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{o.orderNumber}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)', marginTop: '2px' }}>
                        {isTop ? (locale === 'id' ? 'Order TOP · B2B Kredit' : 'TOP Order · B2B Credit') : (locale === 'id' ? 'POS Kasir' : 'POS Cashier')}
                      </div>
                    </td>
                    <td>
                      <div style={{ whiteSpace: 'nowrap' }}>{fmtDate(o.createdAt)}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)', marginTop: '2px' }}>
                        {o.cashier?.displayName || (locale === 'id' ? 'Kasir' : 'Cashier')} · {o.register?.name || o.outlet?.name}
                      </div>
                    </td>
                    <td>{o.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'General Customer')}</td>
                    <td>
                      {o.payments && o.payments.length > 0 ? (
                        <span style={{ fontSize: '12.5px' }}>
                          {o.payments[0]?.paymentMethod?.name || 'Cash'}
                          {o.payments.length > 1 && <span style={{ color: 'var(--text-subtle)' }}> +{o.payments.length - 1}</span>}
                        </span>
                      ) : isTop ? (
                        <span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Tagihan TOP' : 'TOP Billing'}</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>-</span>
                      )}
                    </td>
                    <td>
                      {o.status === 'VOIDED' ? (
                        <span className="badge badge-danger">VOIDED</span>
                      ) : isFullyReturned ? (
                        <span className="badge badge-warning" style={{ background: 'var(--color-danger-bg)', color: 'var(--color-danger)', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                          REFUNDED
                        </span>
                      ) : isPartiallyReturned ? (
                        <span className="badge badge-warning" style={{ background: 'var(--color-warning-bg)', color: 'var(--color-warning)', border: '1px solid rgba(245, 158, 11, 0.4)' }} title={`${totalReturnedQty} dari ${totalOrderedQty} barang diretur`}>
                          PARTIAL RETUR ({totalReturnedQty}/{totalOrderedQty})
                        </span>
                      ) : (
                        <span className="badge badge-success">
                          {o.status}
                        </span>
                      )}

                      {/* Invoicing Status badge ONLY applies to TOP orders */}
                      {(() => {
                        if (!isTop) return null;
                        const activeInvoices = o.invoices?.filter((inv) => inv.status !== 'VOIDED') || [];
                        if (activeInvoices.length > 0) {
                          return (
                            <div style={{ marginTop: '4px' }}>
                              <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>
                                {activeInvoices[0]?.invoiceNumber || 'Difakturkan'}
                              </span>
                            </div>
                          );
                        }
                        if (o.status !== 'VOIDED') {
                          return (
                            <div style={{ marginTop: '4px' }}>
                              <span className="badge badge-warning" style={{ fontSize: '10px', padding: '2px 6px', background: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', border: '1px solid rgba(245, 158, 11, 0.3)', fontWeight: 600 }}>
                                Siap Difakturkan
                              </span>
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </td>

                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                      {(() => {
                        if (o.status === 'VOIDED') {
                          return (
                            <div style={{ fontWeight: 700, color: 'var(--color-danger)' }}>
                              {fmtCurrency(o.totalAmount)}
                            </div>
                          );
                        }

                        const orderRefund = o.returns?.reduce((sum: number, r: any) => sum + Number(r.refundAmount || r.totalAmount || (r.lines ? r.lines.reduce((s: number, l: any) => s + (l.subtotal || (l.unitPrice * l.quantity) || 0), 0) : 0)), 0) || 0;
                        const netTotal = Math.max(0, Number(o.totalAmount || 0) - orderRefund);

                        if (orderRefund > 0) {
                          return (
                            <div>
                              <div style={{ textDecoration: 'line-through', color: 'var(--text-muted)', fontSize: '11px' }}>
                                {fmtCurrency(o.totalAmount)}
                              </div>
                              <div style={{ fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                {fmtCurrency(netTotal)}
                              </div>
                              <div style={{ fontSize: '10px', color: 'var(--color-danger)', fontWeight: 600 }}>
                                (-{fmtCurrency(orderRefund)} {locale === 'id' ? 'Retur' : 'Return'})
                              </div>
                            </div>
                          );
                        }

                        return <div style={{ fontWeight: 700 }}>{fmtCurrency(o.totalAmount)}</div>;
                      })()}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <ActionMenu
                        items={[
                          {
                            label: t('sales.viewDetail'),
                            icon: '🔍',
                            onClick: () => openDetail(o.id),
                          },
                          {
                            label: t('sales.printReceipt'),
                            icon: '🖨️',
                            onClick: () => openReceipt(o.id),
                          },
                          {
                            label: 'Batalkan (Void Penuh)',
                            icon: '⚠️',
                            onClick: () => openVoidForOrder(o.id),
                            danger: true,
                            hidden: (isTop && o.invoices && o.invoices.some((inv) => inv.status !== 'VOIDED')) || o.status === 'VOIDED' || o.status === 'REFUNDED',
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
          totalItems={filteredOrders.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel={locale === 'id' ? 'transaksi' : 'transactions'}
        />
      </div>

      {/* Order Detail Modal */}
      <ModalPortal isOpen={detailModalOpen} onClose={() => setDetailModalOpen(false)}>
        <div className="card" style={{ maxWidth: '750px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>Detail Transaksi #{selectedOrder?.orderNumber}</h2>
                  {selectedOrder && (
                    isTopOrder(selectedOrder) ? (
                      <span className="badge badge-primary" style={{ fontSize: '11px', fontWeight: 700 }}>
                        Order TOP (B2B)
                      </span>
                    ) : (
                      <span className="badge badge-neutral" style={{ fontSize: '11px', fontWeight: 600 }}>
                        {locale === 'id' ? "POS Kasir (Direct)" : "POS Cashier (Direct)"}
                      </span>
                    )
                  )}
                </div>
                <span className={`badge ${selectedOrder?.status === 'COMPLETED' ? 'badge-success' : 'badge-danger'}`}>
                  {selectedOrder?.status}
                </span>
              </div>
              <button className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>✕</button>
            </div>

            {detailLoading ? (
              <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>Memuat detail...</div>
            ) : selectedOrder && (() => {
              const calculateOrderRefundWithTax = (order: SalesOrderItem) => {
                if (!order.returns || order.returns.length === 0) return 0;
                let sumRefund = 0;
                for (const ret of order.returns) {
                  if (ret.lines && ret.lines.length > 0) {
                    for (const rl of ret.lines) {
                      const orderLine = order.lines?.find((ol) => ol.id === rl.salesOrderLineId || ol.productId === rl.productId || ol.product?.id === rl.productId);
                      if (orderLine && orderLine.quantity > 0) {
                        const unitWithTax = ((Number(orderLine.subtotal) || 0) + (Number(orderLine.taxAmount) || 0)) / Number(orderLine.quantity);
                        sumRefund += unitWithTax * Number(rl.quantity);
                      } else {
                        sumRefund += Number(rl.subtotal) || (Number(rl.quantity) * Number(rl.unitPrice));
                      }
                    }
                  } else {
                    sumRefund += Number(ret.refundAmount || ret.totalAmount || 0);
                  }
                }
                return sumRefund;
              };

              const totalOrderRefund = calculateOrderRefundWithTax(selectedOrder);
              const netOrderTotal = Math.max(0, Number(selectedOrder.totalAmount || 0) - totalOrderRefund);

              const getLineReturnInfo = (line: SalesOrderLineItem) => {
                if (!selectedOrder.returns || selectedOrder.returns.length === 0) {
                  const unitGross = Number(line.unitPrice || 0);
                  const qty = Number(line.quantity) > 0 ? Number(line.quantity) : 1;
                  const unitTax = (Number(line.taxAmount) || 0) / qty;
                  const unitPriceIncTax = unitGross + unitTax;
                  const netTotalIncTax = Number(line.subtotal || 0) + Number(line.taxAmount || 0);
                  return {
                    returnedQty: 0,
                    netQty: line.quantity,
                    unitGross,
                    unitPriceIncTax,
                    lineDisc: Number(line.discountAmount || 0),
                    netDisc: Number(line.discountAmount || 0),
                    returnedSubtotal: 0,
                    netSubtotal: line.subtotal,
                    netTax: line.taxAmount || 0,
                    returnedTax: 0,
                    originalTotalIncTax: netTotalIncTax,
                    netTotalIncTax,
                  };
                }
                const lineProdId = line.productId || line.product?.id;
                let returnedQty = 0;

                for (const ret of selectedOrder.returns) {
                  if (ret.lines) {
                    for (const rl of ret.lines) {
                      if ((lineProdId && rl.productId === lineProdId) || rl.salesOrderLineId === line.id) {
                        returnedQty += Number(rl.quantity) || 0;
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
                const originalTotalIncTax = Number(line.subtotal || 0) + Number(line.taxAmount || 0);
                const netTotalIncTax = netSubtotal + netTax;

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

              const netSubtotalSum = selectedOrder.lines?.reduce((s, l) => s + getLineReturnInfo(l).netSubtotal, 0) ?? (selectedOrder.subtotal ?? selectedOrder.totalAmount);
              const netTaxSum = selectedOrder.lines?.reduce((s, l) => s + getLineReturnInfo(l).netTax, 0) ?? (selectedOrder.taxAmount ?? 0);
              const netPaidAmount = selectedOrder.payments && selectedOrder.payments.length > 0
                ? selectedOrder.payments.reduce((s, p) => s + (p.status !== 'VOIDED' ? Number(p.amount || 0) : 0), 0)
                : Math.max(0, Number(selectedOrder.paidAmount || 0) - totalOrderRefund);

              const totalReturnedQty = (selectedOrder.returns || []).reduce((sum: number, r: any) => sum + (r.lines ? r.lines.reduce((s: number, l: any) => s + (Number(l.quantity) || 0), 0) : 0), 0);
              const totalOrderedQty = (selectedOrder.lines || []).reduce((s: number, l: any) => s + (Number(l.quantity) || 0), 0);
              const isFullyReturned = selectedOrder.status === 'REFUNDED' || (totalOrderedQty > 0 && totalReturnedQty >= totalOrderedQty);
              const isPartiallyReturned = !isFullyReturned && totalReturnedQty > 0;

              return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {totalOrderRefund > 0 && (
                  <div className="alert alert-warning" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
                    <div>
                      <strong>{locale === 'id' ? 'Catatan Retur Barang & Refund:' : 'Item Return & Refund Notice:'}</strong>
                      <div>{locale === 'id' ? `Transaksi ini telah mengalami retur barang sebanyak ${selectedOrder.returns?.flatMap((r: any) => r.lines || []).reduce((s: number, l: any) => s + (l.quantity || 0), 0)} unit senilai ` : `This order has refunded `}<strong>{fmtCurrency(totalOrderRefund)}</strong> {locale === 'id' ? '(termasuk pajak).' : `for ${selectedOrder.returns?.flatMap((r: any) => r.lines || []).reduce((s: number, l: any) => s + (l.quantity || 0), 0)} units (inc. tax).`}</div>
                    </div>
                    <div style={{ textAlign: 'right', whiteSpace: 'nowrap', marginLeft: '12px' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Net Penjualan Bersih:' : 'Net Sales Amount:'}</div>
                      <strong style={{ fontSize: '16px', color: 'var(--brand-ocean)' }}>{fmtCurrency(netOrderTotal)}</strong>
                    </div>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', padding: '12px', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px' }}>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Pelanggan" : "Customer"}</div>
                    <strong>{selectedOrder.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Waktu Transaksi' : 'Transaction Time'}</div>
                    <strong>{fmtDate(selectedOrder.createdAt)}</strong>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Kasir & Register' : 'Cashier & Register'}</div>
                    <strong>{selectedOrder.cashier?.displayName || selectedOrder.cashier?.email}</strong>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{selectedOrder.register?.name || selectedOrder.outlet?.name}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Status Transaksi' : 'Transaction Status'}</div>
                    {selectedOrder.status === 'VOIDED' ? (
                      <span className="badge badge-danger">{locale === 'id' ? "VOIDED (Dibatalkan)" : "VOIDED (Cancelled)"}</span>
                    ) : isFullyReturned ? (
                      <span className="badge badge-warning" style={{ background: 'var(--color-danger-bg)', color: 'var(--color-danger)', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                        REFUNDED (Retur Penuh)
                      </span>
                    ) : isPartiallyReturned ? (
                      <span className="badge badge-warning" style={{ background: 'var(--color-warning-bg)', color: 'var(--color-warning)', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
                        PARTIAL RETUR ({totalReturnedQty}/{totalOrderedQty} unit)
                      </span>
                    ) : (
                      <span className="badge badge-success">
                        {selectedOrder.status} ({selectedOrder.paymentStatus})
                      </span>
                    )}
                  </div>
                </div>

                {/* Financial Summary Breakdown Card */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '12px',
                  padding: '16px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-canvas)',
                  border: '1px solid var(--border-color)',
                }}>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Subtotal Kotor</div>
                    <strong style={{ fontSize: '14px', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(selectedOrder.subtotal ?? selectedOrder.totalAmount)}</strong>
                    {totalOrderRefund > 0 && (
                      <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontWeight: 600 }}>Net: {fmtCurrency(netSubtotalSum)}</div>
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Total Diskon & Promo' : 'Total Discounts & Promos'}</div>
                    {isFullyReturned || isPartiallyReturned || totalOrderRefund > 0 ? (
                      <div>
                        {(selectedOrder.discountAmount || 0) > 0 && (
                          <div style={{ textDecoration: 'line-through', color: 'var(--text-muted)', fontSize: '12px' }}>
                            -{fmtCurrency(selectedOrder.discountAmount || 0)}
                          </div>
                        )}
                        <span className="badge badge-neutral" style={{ fontSize: '11px', color: 'var(--color-danger)', fontWeight: 600 }}>
                          {locale === 'id' ? "Dibatalkan / Tidak Berlaku" : "Voided / Not Valid"}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div style={{ fontWeight: 700, fontSize: '14px', color: (selectedOrder.discountAmount || 0) > 0 ? 'var(--color-danger)' : 'var(--text-main)', fontFamily: 'var(--font-mono)' }}>
                          {(selectedOrder.discountAmount || 0) > 0 ? `-${fmtCurrency(selectedOrder.discountAmount || 0)}` : '-'}
                        </div>
                        {selectedOrder.voucherCode && (
                          <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontWeight: 600, marginTop: '2px' }}>
                            Voucher: {selectedOrder.voucherCode}
                          </div>
                        )}
                        {(selectedOrder.loyaltyDiscountAmount || 0) > 0 && (
                          <div style={{ fontSize: '11px', color: 'var(--color-success)', fontWeight: 600, marginTop: '2px' }}>
                            Poin: -{fmtCurrency(selectedOrder.loyaltyDiscountAmount || 0)}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Pajak (PPN / PB1)" : "Tax (VAT / PB1)"}</div>
                    <div style={{ fontWeight: 700, fontSize: '14px', color: (selectedOrder.taxAmount || 0) > 0 ? 'var(--brand-ocean)' : 'var(--text-main)', fontFamily: 'var(--font-mono)' }}>
                      {(selectedOrder.taxAmount || 0) > 0 ? `+${fmtCurrency(selectedOrder.taxAmount || 0)}` : '-'}
                    </div>
                    {totalOrderRefund > 0 && (
                      <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontWeight: 600 }}>Net: +{fmtCurrency(netTaxSum)}</div>
                    )}
                  </div>
                  {selectedOrder.roundingAmount !== undefined && selectedOrder.roundingAmount !== 0 && (
                    <div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Pembulatan</div>
                      <strong style={{ fontSize: '14px', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(selectedOrder.roundingAmount)}</strong>
                    </div>
                  )}
                  <div style={{ borderLeft: '2px solid var(--brand-ocean)', paddingLeft: '12px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Grand Total Tagihan" : "Grand Total"}</div>
                    <strong style={{ fontSize: '16px', color: 'var(--brand-ocean)', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(selectedOrder.totalAmount)}</strong>
                    {totalOrderRefund > 0 && (
                      <div>
                        <div style={{ fontSize: '12px', color: 'var(--brand-ocean)', fontWeight: 700 }}>Net: {fmtCurrency(netOrderTotal)}</div>
                        <div style={{ fontSize: '10.5px', color: 'var(--color-danger)', fontWeight: 600 }}>(-{fmtCurrency(totalOrderRefund)} {locale === 'id' ? 'Retur' : 'Refund'})</div>
                      </div>
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Total Dibayar (Net)" : "Total Paid (Net)"}</div>
                    <strong style={{ fontSize: '14px', color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(netPaidAmount)}</strong>
                    {totalOrderRefund > 0 && (
                      <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>Semula: {fmtCurrency(selectedOrder.paidAmount)} (Refund: -{fmtCurrency(totalOrderRefund)})</div>
                    )}
                    {selectedOrder.changeAmount > 0 && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Kembalian: {fmtCurrency(selectedOrder.changeAmount)}</div>
                    )}
                  </div>
                </div>

                {/* Customer Satisfaction Rating Box */}
                {selectedOrder.ratingScore ? (
                  <div style={{
                    padding: '14px 16px',
                    borderRadius: '10px',
                    background: 'var(--color-warning-bg)',
                    border: '1.5px solid rgba(245, 158, 11, 0.3)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div>
                          <strong style={{ fontSize: '14px', color: 'var(--color-warning)' }}>
                            {locale === 'id' ? 'Penilaian Kepuasan Pelanggan (CSAT)' : 'Customer Satisfaction Rating (CSAT)'}
                          </strong>
                          {selectedOrder.ratingCreatedAt && (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>
                              {fmtDate(selectedOrder.ratingCreatedAt)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <div style={{ fontSize: '18px', color: 'var(--color-warning)', letterSpacing: '2px' }}>
                          {'★'.repeat(selectedOrder.ratingScore)}{'☆'.repeat(5 - selectedOrder.ratingScore)}
                        </div>
                        <span className="badge badge-warning" style={{ fontSize: '12px', fontWeight: 700 }}>
                          {selectedOrder.ratingScore} / 5 ({
                            selectedOrder.ratingScore === 5 ? (locale === 'id' ? 'Sangat Puas' : 'Very Satisfied') :
                            selectedOrder.ratingScore === 4 ? (locale === 'id' ? 'Puas' : 'Satisfied') :
                            selectedOrder.ratingScore === 3 ? (locale === 'id' ? 'Cukup' : 'Neutral') :
                            selectedOrder.ratingScore === 2 ? (locale === 'id' ? 'Kurang Puas' : 'Dissatisfied') :
                            (locale === 'id' ? 'Sangat Kecewa' : 'Very Dissatisfied')
                          })
                        </span>
                      </div>
                    </div>

                    {selectedOrder.ratingTags && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                        {selectedOrder.ratingTags.split(',').map((tag: string, tIdx: number) => (
                          <span key={tIdx} style={{
                            padding: '3px 10px',
                            borderRadius: 'var(--radius-full)',
                            fontSize: '11px',
                            fontWeight: 700,
                            background: 'var(--color-info-bg)',
                            border: '1px solid rgba(56, 189, 248, 0.4)',
                            color: 'var(--brand-ocean)',
                          }}>
                            {tag.trim()}
                          </span>
                        ))}
                      </div>
                    )}

                    {selectedOrder.ratingFeedback && (
                      <div style={{
                        marginTop: '4px',
                        padding: '8px 12px',
                        borderRadius: '6px',
                        background: 'var(--bg-canvas)',
                        border: '1px dashed var(--border-subtle)',
                        fontSize: '12px',
                        fontStyle: 'italic',
                        color: 'var(--text-main)',
                      }}>
                        &ldquo;{selectedOrder.ratingFeedback}&rdquo;
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '12px',
                    color: 'var(--text-muted)',
                  }}>
                    <span>{locale === 'id' ? 'Belum ada penilaian kepuasan pelanggan untuk transaksi ini.' : 'No customer rating recorded for this transaction.'}</span>
                  </div>
                )}

                {/* Line Items */}
                <div>
                  <h4 style={{ fontSize: '14px', marginBottom: '8px' }}>{locale === 'id' ? "Rincian Barang" : "Item Details"}</h4>
                  <table className="data-table">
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
                      {selectedOrder.lines?.map((l) => {
                        const { returnedQty, netQty, unitGross, unitPriceIncTax, lineDisc, netTax, originalTotalIncTax, netTotalIncTax } = getLineReturnInfo(l);
                        return (
                          <tr key={l.id}>
                            <td>
                              <strong>{l.product?.name}</strong>
                              {(() => {
                                const vName = (l as any).variant?.variantName || (l as any).variant?.name || (l as any).variantName;
                                const vSku = (l as any).variant?.sku;
                                const comboAttrs = (l as any).variant?.combinations
                                  ?.map((c: any) => `${c.attributeValue?.attribute?.name || ''}: ${c.attributeValue?.name || ''}`)
                                  .filter(Boolean)
                                  .join(', ');
                                const vAttrs = comboAttrs || (l as any).variant?.attributeValues
                                  ?.map((av: any) => `${av.attributeValue?.attribute?.name || ''}: ${av.attributeValue?.name || av.attributeValue?.value || ''}`)
                                  .filter(Boolean)
                                  .join(', ');
                                const displayText = vAttrs || vName;
                                return displayText ? (
                                  <div style={{ marginTop: '2px' }}>
                                    <span className="badge badge-secondary" style={{ fontSize: '10px', padding: '1px 6px', background: 'var(--brand-ocean-subtle)', color: 'var(--brand-ocean)', border: '1px solid var(--brand-ocean)' }}>
                                      {displayText} {vSku ? `(${vSku})` : ''}
                                    </span>
                                  </div>
                                ) : null;
                              })()}
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SKU: {l.product?.sku}</div>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ fontWeight: 600 }}>
                                {Number(l.quantity).toLocaleString()} {l.uom?.name || l.product?.baseUom?.code || l.product?.baseUom?.name || ''}
                              </div>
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
                            <td style={{ textAlign: 'right', color: 'var(--danger)', fontFamily: 'var(--font-mono)' }}>
                              {isFullyReturned || isPartiallyReturned || totalOrderRefund > 0 ? (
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

                {/* Payments */}
                <div>
                  <h4 style={{ fontSize: '14px', marginBottom: '8px' }}>{locale === 'id' ? "Rincian Pembayaran (Multi-Tender)" : "Payment Details (Multi-Tender)"}</h4>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Metode Bayar' : 'Payment Method'}</th>
                        <th>{locale === 'id' ? 'No. Bukti / Ref' : 'Receipt No. / Ref'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nominal' : 'Amount'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedOrder.payments && selectedOrder.payments.length > 0 ? (
                        <>
                          {selectedOrder.payments.map((p) => (
                            <tr key={p.id}>
                              <td><strong>{p.paymentMethod?.name || 'Cash'}</strong></td>
                              <td>{p.referenceNumber || '-'}</td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: p.amount < 0 ? 'var(--color-danger)' : 'var(--color-success)' }}>
                                {fmtCurrency(p.amount)}
                              </td>
                            </tr>
                          ))}
                          {totalOrderRefund > 0 && !selectedOrder.payments.some((p) => p.amount < 0) && (
                            <tr style={{ background: 'var(--color-danger-bg)' }}>
                              <td><strong style={{ color: 'var(--color-danger)' }}>{locale === 'id' ? "Pengembalian Dana (Refund Kasir)" : "Refund (Cashier Refund)"}</strong></td>
                              <td>-</td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-danger)' }}>
                                -{fmtCurrency(totalOrderRefund)}
                              </td>
                            </tr>
                          )}
                        </>
                      ) : (
                        <tr>
                          <td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', padding: '12px' }}>
                            {locale === 'id' ? 'Belum ada pembayaran langsung (Tagihan Kredit/Piutang TOP)' : 'No direct cashier payments (TOP Credit / AR Account)'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  {totalOrderRefund > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--bg-canvas)', borderRadius: '6px', marginTop: '6px', border: '1px solid var(--border-subtle)', fontSize: '13px' }}>
                      <span style={{ color: 'var(--text-muted)' }}>{locale === 'id' ? "Total Pembayaran Bersih (Net Settle):" : "Net Payment Total (Net Settle):"}</span>
                      <strong style={{ fontSize: '15px', color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>{fmtCurrency(netPaidAmount)}</strong>
                    </div>
                  )}
                </div>

                {/* Sales Invoice & AR Status Section */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <h4 style={{ fontSize: '14px', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>{locale === 'id' ? 'Informasi Faktur Penjualan & Piutang (AR)' : 'Sales Invoice & AR Status'}</span>
                    </h4>
                    <Link href="/sales/invoices" className="btn btn-ghost btn-sm" style={{ fontSize: '12px', color: 'var(--brand-ocean)' }}>
                      {locale === 'id' ? 'Buka Menu Faktur' : 'View Invoices'}
                    </Link>
                  </div>

                  {selectedOrder.invoices && selectedOrder.invoices.length > 0 ? (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'No. Faktur' : 'Invoice #'}</th>
                          <th>{locale === 'id' ? 'Tgl Jatuh Tempo' : 'Due Date'}</th>
                          <th>{locale === 'id' ? 'Status Faktur' : 'Status'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Tagihan' : 'Invoice Total'}</th>
                          <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Sisa Piutang (AR)' : 'Outstanding'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedOrder.invoices.map((inv) => {
                          const isVoided = inv.status === 'VOIDED';
                          const hasPartialReturn = totalOrderRefund > 0 && !isVoided;
                          const netInvoiceTotal = Math.max(0, Number(inv.totalAmount ?? selectedOrder.totalAmount) - totalOrderRefund);

                          return (
                            <tr key={inv.id} style={{ opacity: isVoided ? 0.65 : 1 }}>
                              <td>
                                <strong style={{ fontFamily: 'var(--font-mono)', color: isVoided ? 'var(--text-muted)' : 'var(--brand-ocean)' }}>
                                  {inv.invoiceNumber}
                                </strong>
                              </td>
                              <td>{fmtDate(inv.dueDate || undefined)}</td>
                              <td>
                                <span className={`badge ${
                                  inv.status === 'PAID' && hasPartialReturn ? 'badge-warning' :
                                  inv.status === 'PAID' ? 'badge-success' :
                                  inv.status === 'PARTIALLY_PAID' ? 'badge-warning' :
                                  inv.status === 'VOIDED' ? 'badge-danger' : 'badge-neutral'
                                }`} style={{
                                  fontSize: '11px',
                                  background: hasPartialReturn && inv.status === 'PAID' ? 'var(--color-warning-bg)' : undefined,
                                  color: hasPartialReturn && inv.status === 'PAID' ? 'var(--color-warning-text)' : undefined,
                                  border: hasPartialReturn && inv.status === 'PAID' ? '1px solid rgba(245, 158, 11, 0.3)' : undefined,
                                  fontWeight: 600,
                                }}>
                                  {hasPartialReturn && inv.status === 'PAID' ? (locale === 'id' ? 'PARTIAL RETUR (LUNAS)' : 'PARTIAL REFUND (PAID)') : inv.status}
                                </span>
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                                <div>{fmtCurrency(inv.totalAmount ?? selectedOrder.totalAmount)}</div>
                                {hasPartialReturn && (
                                  <div>
                                    <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', fontWeight: 700 }}>
                                      Net: {fmtCurrency(netInvoiceTotal)}
                                    </div>
                                    <div style={{ fontSize: '10px', color: 'var(--color-danger)', fontWeight: 600 }}>
                                      (-{fmtCurrency(totalOrderRefund)} Retur)
                                    </div>
                                  </div>
                                )}
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: isVoided ? 'var(--text-muted)' : (Number(inv.outstandingAmount) > 0 ? 'var(--color-danger)' : 'var(--color-success)') }}>
                                {isVoided ? (
                                  <div>
                                    <span>Rp 0</span>
                                    <div style={{ fontSize: '10px', color: 'var(--color-danger)' }}>{locale === 'id' ? "Dibatalkan (VOID)" : "Voided (VOID)"}</div>
                                  </div>
                                ) : (
                                  fmtCurrency(inv.outstandingAmount)
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <div style={{
                      padding: '12px 16px',
                      borderRadius: '6px',
                      backgroundColor: 'var(--bg-secondary)',
                      border: '1px dashed var(--border-color)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '13px',
                    }}>
                      <div style={{ color: 'var(--text-muted)' }}>
                        {isTopOrder(selectedOrder)
                          ? (locale === 'id'
                              ? 'Pesanan ini belum difakturkan. Anda dapat mengkonsolidasikan pesanan ini ke Faktur Penjualan pada menu Faktur Penjualan.'
                              : 'This TOP order has not been invoiced yet. Consolidate it on the Sales Invoices page.')
                          : (locale === 'id'
                              ? 'Transaksi langsung kasir POS dengan cetak struk otomatis.'
                              : 'Direct cashier POS sale with instant receipt print.')}
                      </div>
                      {isTopOrder(selectedOrder) && selectedOrder.status !== 'VOIDED' && (
                        <Link href="/sales/invoices" className="btn btn-primary btn-sm" style={{ whiteSpace: 'nowrap', marginLeft: '12px' }}>
                          {locale === 'id' ? 'Buat Faktur Penjualan' : 'Create Invoice'}
                        </Link>
                      )}
                    </div>
                  )}
                </div>

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderTop: '1px solid var(--border-color)',
                  paddingTop: '16px',
                  flexWrap: 'wrap',
                  gap: '12px'
                }}>
                  {/* Left Side: Hazardous & Reversible Actions */}
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    {(() => {
                      const activeInvoices = selectedOrder.invoices?.filter((inv) => inv.status !== 'VOIDED') || [];
                      if (isTopOrder(selectedOrder) && activeInvoices.length > 0) {
                        return (
                          <div style={{
                            padding: '8px 12px',
                            borderRadius: '6px',
                            background: 'var(--color-info-bg)',
                            border: '1px solid rgba(56, 189, 248, 0.3)',
                            fontSize: '12px',
                            color: 'var(--brand-ocean)',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}>
                            <span>ℹ️</span>
                            <span>
                              {locale === 'id'
                                ? `Pesanan TOP ini telah difakturkan (${activeInvoices[0]?.invoiceNumber}). Pembatalan dan retur dikelola melalui menu Faktur Penjualan.`
                                : `This TOP order is invoiced (${activeInvoices[0]?.invoiceNumber}). Void & returns are managed via Sales Invoices.`}
                            </span>
                          </div>
                        );
                      }

                      const isPosDirect = !isTopOrder(selectedOrder);

                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                            {selectedOrder.status !== 'VOIDED' && selectedOrder.status !== 'REFUNDED' && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => setVoidModalOpen(true)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                              >
                                <span>{locale === 'id' ? "Batalkan Transaksi (Void Penuh)" : "Void Transaction (Full Void)"}</span>
                              </button>
                            )}
                          </div>
                          {isPosDirect && selectedOrder.status !== 'VOIDED' && selectedOrder.status !== 'REFUNDED' && (
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', maxWidth: '500px' }}>
                              <strong>{locale === 'id' ? "Aturan Transaksi Kasir POS" : "POS Cashier Transaction Rules"}</strong>: Pembatalan dilakukan secara <strong>Void Penuh</strong>. Jika pelanggan hanya mengembalikan sebagian barang, lakukan Void lalu kasir membuat transaksi baru di POS untuk barang yang dipertahankan agar aturan diskon & promo terhitung ulang secara akurat.
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Return History for this order */}
                  {(() => {
                    const orderReturns = (selectedOrder.returns && selectedOrder.returns.length > 0)
                      ? selectedOrder.returns
                      : returnsList.filter((r) => r.salesOrderId === selectedOrder.id || r.salesOrder?.id === selectedOrder.id);
                    if (orderReturns.length === 0) return null;
                    return (
                      <div style={{ width: '100%', marginTop: '8px', padding: '8px 12px', background: 'var(--bg-secondary)', borderRadius: '6px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-warning)' }}>
                            Riwayat Retur Pesanan Ini ({orderReturns.length}):
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          {orderReturns.map((ret: any) => (
                            <button
                              key={ret.id}
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ fontSize: '11px', padding: '4px 8px' }}
                              onClick={() => {
                                setSelectedReturn(ret);
                                setReturnDetailModalOpen(true);
                              }}
                            >
                              {ret.returnNumber || `#RET-${ret.id?.slice(-6)}`} ({fmtCurrency(ret.refundAmount || ret.totalAmount || 0)})
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Right Side: Operational Actions */}
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginLeft: 'auto' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => openReceipt(selectedOrder.id)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <span>{locale === 'id' ? 'Cetak Struk' : 'Print Receipt'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setDetailModalOpen(false)}
                      style={{ minWidth: '70px' }}
                    >
                      {locale === 'id' ? "Tutup" : "Close"}
                    </button>
                  </div>
                </div>
              </div>
              );
            })()}
        </div>
      </ModalPortal>

      {/* Modal Direct / TOP Order Creation */}
      <ModalPortal isOpen={createModalOpen} onClose={() => setCreateModalOpen(false)}>
        <div className="card" style={{ maxWidth: '880px', width: '100%', maxHeight: '92vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                  {formOrderMode === 'TOP_ORDER' ? (locale === 'id' ? 'Buat Pesanan Penjualan (Sales Order TOP)' : 'Create Sales Order (TOP)') : (locale === 'id' ? 'Form Penjualan Direct Tunai' : 'Direct Cash Sale Form')}
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  {formOrderMode === 'TOP_ORDER'
                    ? (locale === 'id' ? 'Pesanan pelanggan dengan Term of Payment (TOP). Dapat dibuat berulang kali sebelum digabungkan ke Faktur Penjualan.' : 'Customer orders with Term of Payment (TOP). Can be created repeatedly before consolidating into a Sales Invoice.')
                    : (locale === 'id' ? 'Terbitkan penjualan langsung tunai tanpa kasir POS.' : 'Issue a direct cash sale without the POS cashier.')}
                </p>
              </div>
              <button className="btn btn-ghost" onClick={() => setCreateModalOpen(false)}>✕</button>
            </div>

            {/* Mode Switcher */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', background: 'var(--bg-canvas)', padding: '6px', borderRadius: 'var(--radius-md)' }}>
              <button
                type="button"
                className={`btn btn-sm ${formOrderMode === 'TOP_ORDER' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ flex: 1 }}
                onClick={() => {
                  setFormOrderMode('TOP_ORDER');
                  setFormTOP('NET_30');
                  const curr = customers.find((c) => c.id === formCustomerId);
                  const isTop = curr && (curr.allowTop === true || String(curr.allowTop) === 'true' || Number(curr.allowTop) === 1);
                  if (!isTop) {
                    setFormCustomerId('');
                  }
                }}
              >
                {locale === 'id' ? "Pesanan Penjualan TOP (B2B Multi-Order)" : "TOP Sales Order (B2B Multi-Order)"}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${formOrderMode === 'DIRECT_CASH' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ flex: 1 }}
                onClick={() => {
                  setFormOrderMode('DIRECT_CASH');
                  setFormTOP('CASH');
                }}
              >
                {locale === 'id' ? "Penjualan Langsung Tunai (Lunas Instan)" : "Direct Cash Sale (Paid Instantly)"}
              </button>
            </div>

            <form onSubmit={handleCreateDirectOrder} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', alignItems: 'center' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Cabang Outlet (Mengikuti Header)" : "Outlet (Follows Header)"}
                  </label>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    minHeight: '38px',
                  }}>
                    <span style={{ fontWeight: 700, fontSize: '13px' }}>
                      {outlets.find((o) => o.id === formOutletId)?.name || activeOutlet?.name || 'Outlet'}
                    </span>
                    <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>{locale === 'id' ? "Otomatis" : "Automatic"}</span>
                  </div>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    Gudang Stok <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <select
                    className="form-control"
                    value={formWarehouseId}
                    onChange={(e) => {
                      const newWhId = e.target.value;
                      setFormWarehouseId(newWhId);
                      formLines.forEach((l) => {
                        if (l.productId) loadLotsForProduct(l.productId, newWhId);
                      });
                    }}
                    required
                  >
                    {(() => {
                      const outletWhs = warehouses.filter((w) => !formOutletId || (w.outletId || w.outlet?.id) === formOutletId);
                      return outletWhs.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} {w.isDefault ? (locale === 'id' ? '(Gudang Utama)' : '(Main Warehouse)') : ''}
                        </option>
                      ));
                    })()}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    Pelanggan / Customer {formOrderMode === 'TOP_ORDER' && <span style={{ color: 'var(--color-danger)' }}>*</span>}
                  </label>
                  {(() => {
                    const topCustomers = customers.filter((c) => c.allowTop === true || String(c.allowTop) === 'true' || Number(c.allowTop) === 1);
                    const displayedCustomers = formOrderMode === 'TOP_ORDER' ? topCustomers : customers;

                    return (
                      <>
                        <SearchableSelect
                          options={[
                            ...(formOrderMode === 'DIRECT_CASH' ? [{ value: '', label: locale === 'id' ? 'Pelanggan Umum / Walk-in' : 'Walk-in / General Customer', subLabel: locale === 'id' ? 'Penjualan Langsung Non-Member' : 'Direct Non-Member Sale' }] : []),
                            ...displayedCustomers.map((c) => {
                              const isBlocked = c.status === 'BLOCKED';
                              return {
                                value: c.id,
                                label: `${isBlocked ? '[DIBLOKIR] ' : ''}${c.name} (${c.code || 'NO-CODE'})`,
                                subLabel: isBlocked
                                  ? 'AKUN DIBLOKIR / DITANGGUHKAN'
                                  : `${c.phone ? `${c.phone}` : 'Member'}${c.allowTop ? (locale === 'id' ? ' • ✓ TOP/Kredit Aktif' : ' • ✓ TOP/Credit Active') : ''}${c.paymentTerm ? ` • ${c.paymentTerm.name}` : ''}`,
                                badge: isBlocked ? 'BLOCKED' : undefined,
                                badgeColor: isBlocked ? 'var(--color-danger)' : undefined,
                                disabled: isBlocked,
                              };
                            })
                          ]}
                          value={formCustomerId}
                          onChange={(val) => {
                            const cust = customers.find((c) => c.id === val);
                            if (cust?.status === 'BLOCKED') {
                              showNotification('error', (locale === 'id' ? `Pelanggan "${cust.name}" sedang DIBLOKIR (BLOCKED). Transaksi tidak diizinkan.` : `Customer "${cust.name}" is BLOCKED. Transaction not allowed.`));
                              return;
                            }
                            setFormCustomerId(val);
                            if (cust?.paymentTerm?.name) {
                              if (cust.paymentTerm.dueDays === 7) setFormTOP('NET_7');
                              else if (cust.paymentTerm.dueDays === 14) setFormTOP('NET_14');
                              else if (cust.paymentTerm.dueDays === 30) setFormTOP('NET_30');
                              else if (cust.paymentTerm.dueDays === 60) setFormTOP('NET_60');
                            }
                          }}
                          placeholder={formOrderMode === 'TOP_ORDER' ? (topCustomers.length > 0 ? (locale === 'id' ? '-- Pilih Pelanggan TOP Berizin Kredit --' : '-- Select Credit-Approved TOP Customer --') : (locale === 'id' ? '-- Tidak ada pelanggan dengan izin TOP --' : '-- No customers with TOP permission --')) : (locale === 'id' ? '-- Pelanggan Umum / Pilih Pelanggan --' : '-- Walk-in Customer / Select Customer --')}
                          searchPlaceholder={locale === 'id' ? "Cari nama atau no. telepon pelanggan..." : "Search customer name or phone..."}
                        />
                        {formCustomerId && (() => {
                          const chosen = customers.find((c) => c.id === formCustomerId);
                          if (chosen?.status === 'BLOCKED') {
                            return (
                              <div style={{ fontSize: '11px', color: 'var(--color-danger)', fontWeight: 600, marginTop: '4px' }}>
                                {locale === 'id' ? "Pelanggan ini sedang DIBLOKIR. Anda tidak dapat membuat transaksi untuk pelanggan ini." : "This customer is BLOCKED. You cannot create transactions for this customer."}
                              </div>
                            );
                          }
                          return null;
                        })()}
                        {formOrderMode === 'TOP_ORDER' && (
                          <div style={{ fontSize: '11px', color: topCustomers.length > 0 ? 'var(--text-muted)' : 'var(--color-warning)', marginTop: '4px' }}>
                            {topCustomers.length > 0
                              ? `Menampilkan ${topCustomers.length} pelanggan yang memiliki izin fasilitas kredit/TOP.`
                              : (locale === 'id' ? 'Belum ada pelanggan berizin kredit (Allow Credit/TOP). Aktifkan di Master Kontak Pelanggan.' : 'No credit-approved customers yet (Allow Credit/TOP). Enable it in Customer Contacts.')}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    {locale === 'id' ? "Syarat Pembayaran (TOP)" : "Payment Terms (TOP)"}
                  </label>
                  {formOrderMode === 'TOP_ORDER' ? (
                    <select
                      className="form-control"
                      value={formTOP}
                      onChange={(e) => setFormTOP(e.target.value)}
                    >
                      <option value="NET_7">{locale === 'id' ? "NET 7 (Tempo 7 Hari)" : "NET 7 (7-Day Terms)"}</option>
                      <option value="NET_14">{locale === 'id' ? "NET 14 (Tempo 14 Hari)" : "NET 14 (14-Day Terms)"}</option>
                      <option value="NET_30">{locale === 'id' ? "NET 30 (Tempo 30 Hari)" : "NET 30 (30-Day Terms)"}</option>
                      <option value="NET_60">{locale === 'id' ? "NET 60 (Tempo 60 Hari)" : "NET 60 (60-Day Terms)"}</option>
                      <option value="MONTHLY_RECAP">{locale === 'id' ? "Rekap Bulanan (Akhir Bulan)" : "Monthly Recap (Month End)"}</option>
                      <option value="COD">Cash On Delivery (COD)</option>
                    </select>
                  ) : (
                    <input
                      type="text"
                      className="form-control"
                      value={locale === 'id' ? "Tunai / Lunas Langsung (CASH)" : 'Cash / Paid Immediately (CASH)'}
                      disabled
                    />
                  )}
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    {formOrderMode === 'TOP_ORDER'
                      ? (locale === 'id' ? 'Pesanan ini berstatus "Belum Difakturkan". Faktur gabungan diterbitkan di menu Faktur Penjualan.' : 'This order is "Not Invoiced". Consolidated invoices are issued in the Sales Invoices menu.')
                      : (locale === 'id' ? 'Penjualan langsung lunas tanpa termin kredit.' : 'Direct sale paid in full without credit terms.')}
                  </div>
                </div>
              </div>


              {/* Line Items */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div>
                    <label style={{ fontSize: '13px', fontWeight: 700 }}>
                      Item Barang Penjualan ({formLines.length} Item)
                    </label>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? "Pilih produk dengan pencarian nama/SKU, tentukan kuantitas, harga satuan, pajak, dan diskon." : "Search products by name/SKU, then set quantity, unit price, tax, and discount."}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setFormLines([
                        ...formLines,
                        {
                          productId: '',
                          variantId: '',
                          quantity: 1,
                          unitPrice: 0,
                          taxRate: defaultSalesTax ? Number(defaultSalesTax.rate) : 11,
                          discountAmount: 0,
                        },
                      ])
                    }
                  >
                    {locale === 'id' ? "Tambah Baris Barang" : "Add Item Row"}
                  </button>
                </div>

                <div style={{ border: '1px solid var(--border-subtle)', borderRadius: '8px', overflowX: 'auto', overflowY: 'visible', minHeight: formLines.length > 0 ? '220px' : 'auto' }}>
                  <table className="data-table" style={{ margin: 0, minWidth: '820px' }}>
                    <thead>
                      <tr>
                        <th style={{ width: '32%', minWidth: '240px' }}>{locale === 'id' ? 'Pilih Produk & SKU' : 'Select Product & SKU'}</th>
                        <th style={{ textAlign: 'center', width: '15%', minWidth: '110px' }}>{locale === 'id' ? 'Qty' : 'Qty'}</th>
                        <th style={{ textAlign: 'right', width: '16%', minWidth: '130px' }}>{locale === 'id' ? 'Harga Satuan (Rp)' : 'Unit Price (Rp)'}</th>
                        <th style={{ textAlign: 'center', width: '14%', minWidth: '120px' }}>{locale === 'id' ? 'Pajak' : 'Tax'}</th>
                        <th style={{ textAlign: 'right', width: '12%', minWidth: '100px' }}>{locale === 'id' ? 'Diskon (Rp)' : 'Discount (Rp)'}</th>
                        <th style={{ textAlign: 'right', width: '15%', minWidth: '120px' }}>{locale === 'id' ? 'Subtotal (Rp)' : 'Subtotal (Rp)'}</th>
                        <th style={{ textAlign: 'center', width: '5%', minWidth: '40px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {formLines.map((line, idx) => {
                        const qty = Number(line.quantity) || 0;
                        const price = Number(line.unitPrice) || 0;
                        const disc = Number(line.discountAmount) || 0;
                        const lineSub = Math.max(0, qty * price - disc);
                        const lineTax = line.taxRate ? (lineSub * Number(line.taxRate)) / 100 : 0;
                        const lineTotal = lineSub + lineTax;

                        return (
                          <tr key={idx}>
                            <td>
                              <SearchableSelect
                                options={products.map((p) => {
                                  const prodPrice = Number((p as any).baseSellingPrice ?? (p as any).sellingPrice ?? (p as any).price ?? (p as any).sellPrice ?? 0);
                                  const uom = (p as any).baseUom?.code || (p as any).baseUom?.name || (p as any).uom?.code || (p as any).uom?.name || '';
                                  return {
                                    value: p.id,
                                    label: `${p.name}`,
                                    subLabel: `${p.sku || '-'} • ${fmtCurrency(prodPrice)}${uom ? ` / ${uom}` : ''}${p.hasVariants ? (locale === 'id' ? ' • Varian' : ' • Variant') : ''}`,
                                  };
                                })}
                                value={line.productId}
                                onChange={(prodId) => handleProductChange(idx, prodId)}
                                placeholder={locale === 'id' ? "-- Cari Nama / SKU Produk --" : "-- Search Product Name / SKU --"}
                                searchPlaceholder={locale === 'id' ? "Cari nama produk, SKU..." : "Search product name, SKU..."}
                                required
                              />
                              {line.productId && (() => {
                                const p = products.find((prod) => prod.id === line.productId);
                                if (!p?.hasVariants || !p.variants || p.variants.length === 0) return null;
                                return (
                                  <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                      <span style={{ fontSize: '11px', color: 'var(--brand-ocean)', whiteSpace: 'nowrap', fontWeight: 700 }}>{locale === 'id' ? "Varian:" : "Variant:"}</span>
                                      <select
                                        className="form-control form-control-sm"
                                        value={line.variantId || ''}
                                        onChange={(e) => handleVariantChange(idx, e.target.value)}
                                        required
                                        style={{
                                          fontSize: '11px',
                                          padding: '2px 6px',
                                          height: '28px',
                                          flex: 1,
                                          border: !line.variantId ? '1.5px solid var(--color-danger, #ef4444)' : '1px solid var(--border-subtle)',
                                          backgroundColor: !line.variantId ? 'var(--color-danger-bg)' : undefined,
                                        }}
                                      >
                                        <option value="">{locale === 'id' ? "-- Wajib Pilih Varian --" : "-- Select Required Variant --"}</option>
                                        {p.variants.map((v: any) => {
                                          const combo = v.combinations?.map((c: any) => c.attributeValue?.name).filter(Boolean).join(' / ');
                                          const attrStr = combo || (v.attributeValues || [])
                                            .map((av: any) => `${av.attributeValue?.attribute?.name || ''}: ${av.attributeValue?.name || av.attributeValue?.value || ''}`)
                                            .filter(Boolean)
                                            .join(', ') || v.variantName || v.name || v.sku;
                                          const vPrice = Number(v.price ?? v.finalPrice ?? v.sellingPrice ?? 0);
                                          const vStock = warehouseStockMap[`${p.id}_${v.id}`] ?? warehouseStockMap[v.id] ?? Number(v.availableStock ?? v.quantityOnHand ?? 0);
                                          return (
                                            <option key={v.id} value={v.id}>
                                              {attrStr} {v.sku ? `(${v.sku})` : ''} • Stok: {vStock} pcs {vPrice > 0 ? `• ${fmtCurrency(vPrice)}` : ''}
                                            </option>
                                          );
                                        })}
                                      </select>
                                    </div>
                                    {line.variantId && (() => {
                                      const selV = p.variants?.find((v: any) => v.id === line.variantId);
                                      const vStock = warehouseStockMap[`${p.id}_${line.variantId}`] ?? warehouseStockMap[line.variantId] ?? Number(selV?.availableStock ?? selV?.quantityOnHand ?? 0);
                                      return (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', marginTop: '2px' }}>
                                          <span
                                            className="badge"
                                            style={{
                                              backgroundColor: vStock > 0 ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                                              color: vStock > 0 ? 'var(--color-success-text)' : 'var(--color-danger-text)',
                                              fontWeight: 700,
                                              fontSize: '11px',
                                              padding: '2px 8px',
                                              border: `1px solid ${vStock > 0 ? 'rgba(5, 150, 105, 0.3)' : 'rgba(220, 38, 38, 0.3)'}`,
                                            }}
                                          >
                                            Stok Tersedia: {vStock} pcs
                                          </span>
                                        </div>
                                      );
                                    })()}
                                    {!line.variantId && (
                                      <span style={{ fontSize: '10px', color: 'var(--color-danger, #ef4444)', fontWeight: 600 }}>
                                        {locale === 'id' ? "Produk memiliki varian, wajib memilih salah satu varian sebelum disimpan." : "This product has variants; select one before saving."}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                              {line.productId && ((productLotsMap[line.variantId ? `${line.productId}_${line.variantId}` : line.productId]?.length ?? 0) > 0 || (productLotsMap[line.productId]?.length ?? 0) > 0) && (
                                <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', fontWeight: 600 }}>Lot:</span>
                                  <select
                                    className="form-control form-control-sm"
                                    value={line.lotId || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setFormLines((prev) =>
                                        prev.map((item, i) => (i === idx ? { ...item, lotId: val } : item))
                                      );
                                    }}
                                    style={{ fontSize: '11px', padding: '2px 6px', height: '28px', flex: 1 }}
                                  >
                                    <option value="">Auto {productPolicyMap[line.variantId ? `${line.productId}_${line.variantId}` : line.productId] ?? productPolicyMap[line.productId] ?? 'FIFO'} (Otomatis)</option>
                                    {(productLotsMap[line.variantId ? `${line.productId}_${line.variantId}` : line.productId] || productLotsMap[line.productId] || []).map((lot: any) => (
                                      <option key={lot.lotId} value={lot.lotId}>
                                        Lot: {lot.lotNumber} • Exp: {lot.expiryDate ? new Date(lot.expiryDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US') : '-'} • Sisa: {lot.qtyAvailable ?? lot.qtyOnHand ?? 0}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </td>

                            <td>
                              <QuantityWithUomInput
                                productId={line.productId}
                                products={products}
                                qty={line.quantity}
                                selectedUomId={line.uomId}
                                onChangeQty={(newQty) => {
                                  const val = newQty === '' ? '' : (parseFloat(newQty) || 0);
                                  setFormLines((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, quantity: val } : item))
                                  );
                                }}
                                onChangeUom={(newUomId, ratio) => {
                                  const p = products.find((prod) => prod.id === line.productId);
                                  const basePrice = Number((p as any)?.baseSellingPrice ?? (p as any)?.sellingPrice ?? (p as any)?.price ?? 0);
                                  const newRatio = ratio || 1;
                                  const oldRatio = (line as any).ratio || (p?.uomConversions?.find((c: any) => c.fromUomId === line.uomId)?.conversionRatio) || 1;
                                  let nextQty = line.quantity;
                                  if (typeof nextQty === 'number' && nextQty > 0 && oldRatio !== newRatio) {
                                    nextQty = Number(((nextQty * oldRatio) / newRatio).toFixed(4));
                                  }
                                  setFormLines((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            uomId: newUomId,
                                            ratio: newRatio,
                                            quantity: nextQty,
                                            unitPrice: basePrice * newRatio,
                                          }
                                        : item
                                    )
                                  );
                                }}
                                size="sm"
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                className="form-control form-control-sm"
                                min="0"
                                step="any"
                                value={line.unitPrice}
                                onChange={(e) => {
                                  const val = e.target.value === '' ? '' : (parseFloat(e.target.value) || 0);
                                  setFormLines((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, unitPrice: val } : item))
                                  );
                                }}
                                style={{ textAlign: 'right', fontWeight: 600 }}
                                required
                              />
                            </td>
                            <td>
                              <select
                                className="form-control form-control-sm"
                                value={line.taxRate}
                                onChange={(e) => {
                                  const val = Number(e.target.value) || 0;
                                  setFormLines((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, taxRate: val } : item))
                                  );
                                }}
                                style={{ fontSize: '11px' }}
                              >
                                <option value="0">{locale === 'id' ? "Bebas Pajak (0%)" : "Tax Exempt (0%)"}</option>
                                {salesTaxes.map((t) => (
                                  <option key={t.id} value={t.rate}>
                                    {t.name} ({t.rate}%)
                                  </option>
                                ))}
                                {!salesTaxes.some((t) => Number(t.rate) === 11) && (
                                  <option value="11">PPN 11%</option>
                                )}
                                {!salesTaxes.some((t) => Number(t.rate) === 12) && (
                                  <option value="12">PPN 12%</option>
                                )}
                              </select>
                            </td>
                            <td>
                              <input
                                type="number"
                                className="form-control form-control-sm"
                                min="0"
                                step="any"
                                value={line.discountAmount}
                                onChange={(e) => {
                                  const val = e.target.value === '' ? '' : (parseFloat(e.target.value) || 0);
                                  setFormLines((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, discountAmount: val } : item))
                                  );
                                }}
                                style={{ textAlign: 'right' }}
                              />
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                              {fmtCurrency(lineTotal)}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              {formLines.length > 1 && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setFormLines(formLines.filter((_, i) => i !== idx))}
                                  style={{ color: 'var(--color-danger)' }}
                                >
                                  ✕
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Summary calculation breakdown */}
                {(() => {
                  const totals = calculateDirectTotal();
                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px', marginTop: '10px' }}>
                      <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '8px 12px' }}>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>SUBTOTAL KOTOR</div>
                        <div style={{ fontSize: '13px', fontWeight: 700, fontFamily: 'var(--font-mono)', marginTop: '2px' }}>{fmtCurrency(totals.grossSubtotal)}</div>
                      </div>
                      <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '8px 12px' }}>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>{locale === 'id' ? 'TOTAL DISKON' : 'TOTAL DISCOUNT'}</div>
                        <div style={{ fontSize: '13px', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--color-warning)', marginTop: '2px' }}>
                          {totals.totalDiscount > 0 ? `-${fmtCurrency(totals.totalDiscount)}` : 'Rp 0'}
                        </div>
                      </div>
                      <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '8px 12px' }}>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>{locale === 'id' ? "TOTAL PAJAK (PPN)" : "TOTAL TAX (VAT)"}</div>
                        <div style={{ fontSize: '13px', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ocean)', marginTop: '2px' }}>
                          {totals.totalTax > 0 ? `+${fmtCurrency(totals.totalTax)}` : 'Rp 0'}
                        </div>
                      </div>
                      <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: '6px', padding: '8px 12px' }}>
                        <div style={{ fontSize: '10px', color: 'var(--color-success)', fontWeight: 700 }}>{locale === 'id' ? 'GRAND TOTAL PENJUALAN' : 'GRAND TOTAL SALES'}</div>
                        <div style={{ fontSize: '15px', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--color-success)', marginTop: '2px' }}>{fmtCurrency(totals.total)}</div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                <div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Total Penjualan' : 'Total Sales'}</div>
                  <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                    {fmtCurrency(calculateDirectTotal().total)}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="btn btn-ghost" onClick={() => setCreateModalOpen(false)}>
                    {locale === 'id' ? "Batal" : "Cancel"}
                  </button>
                  <button type="submit" className="btn btn-success" disabled={submittingDirectOrder}>
                    {submittingDirectOrder ? (locale === 'id' ? 'Memproses Penjualan...' : 'Processing Sale...') : 'Terbitkan Penjualan'}
                  </button>
                </div>
              </div>
            </form>
          </div>
      </ModalPortal>

      {/* Return Modal */}
      <ModalPortal isOpen={returnModalOpen && !!selectedOrder} onClose={() => setReturnModalOpen(false)}>
        {selectedOrder && (
          <div className="card" style={{ maxWidth: '820px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--color-warning)' }}>
                  {locale === 'id' ? "Form Retur Penjualan (Sales Return)" : "Sales Return Form"}
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  Order #{selectedOrder.orderNumber} &bull; Pelanggan: {selectedOrder.customer?.name || 'Umum'}
                </p>
              </div>
              <button className="btn btn-ghost" onClick={() => setReturnModalOpen(false)}>✕</button>
            </div>

            {selectedOrder.invoices && selectedOrder.invoices.length > 0 && (
              <div style={{ fontSize: '12.5px', marginBottom: '16px', display: 'flex', gap: '10px', alignItems: 'flex-start', background: 'var(--color-info-bg)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: '8px', padding: '12px' }}>
                <span style={{ fontSize: '16px', lineHeight: 1 }}>ℹ️</span>
                <div style={{ color: 'var(--text-main, #334155)' }}>
                  {locale === 'id' ? <><strong>Integrasi Faktur & Nota Kredit Otomatis:</strong> Pesanan ini terhubung dengan Faktur Penjualan (No. Faktur: <strong>{selectedOrder.invoices.map((inv) => inv.invoiceNumber).join(', ')}</strong>). Sistem akan <em>secara otomatis menerbitkan Nota Kredit (Credit Note)</em> dan menyesuaikan saldo piutang/kas serta mengembalikan stok barang ke gudang saat Anda mengonfirmasi retur ini.</> : <><strong>Automatic Invoice & Credit Note Integration:</strong> This order is linked to Sales Invoice #{' '}<strong>{selectedOrder.invoices.map((inv) => inv.invoiceNumber).join(', ')}</strong>. The system will <em>automatically issue a Credit Note</em>, adjust accounts receivable/cash, and return stock to warehouse upon return confirmation.</>}
                </div>
              </div>
            )}

            <form onSubmit={handleReturnOrder} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600 }}>
                    {locale === 'id' ? "Pilih Barang yang Dikembalikan & Jumlah:" : "Select Returned Items & Quantity:"}
                  </label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline"
                      style={{ fontSize: '11px', padding: '4px 10px' }}
                      onClick={() => {
                        const newLines: Record<string, number> = {};
                        for (const line of selectedOrder.lines || []) {
                          const lineProdId = line.productId || line.product?.id;
                          let alreadyReturned = 0;
                          if (selectedOrder.returns) {
                            for (const ret of selectedOrder.returns) {
                              if (ret.lines) {
                                for (const rl of ret.lines) {
                                  if ((lineProdId && rl.productId === lineProdId) || rl.salesOrderLineId === line.id) {
                                    alreadyReturned += rl.quantity || 0;
                                  }
                                }
                              }
                            }
                          }
                          const rem = Math.max(0, line.quantity - alreadyReturned);
                          if (rem > 0) newLines[line.id] = rem;
                        }
                        setReturnLines(newLines);
                      }}
                    >
                      {locale === 'id' ? "Retur Semua (Full Refund)" : "Return All (Full Refund)"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ fontSize: '11px', padding: '4px 10px' }}
                      onClick={() => setReturnLines({})}
                    >
                      ↺ Reset
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {selectedOrder.lines?.map((line) => {
                    const lineProdId = line.productId || line.product?.id;
                    let alreadyReturned = 0;
                    if (selectedOrder.returns) {
                      for (const ret of selectedOrder.returns) {
                        if (ret.lines) {
                          for (const rl of ret.lines) {
                            if ((lineProdId && rl.productId === lineProdId) || rl.salesOrderLineId === line.id) {
                              alreadyReturned += rl.quantity || 0;
                            }
                          }
                        }
                      }
                    }
                    const remainingQty = Math.max(0, line.quantity - alreadyReturned);
                    const currentQty = returnLines[line.id] ?? 0;
                    const lineNetPaid = (line.subtotal || 0) + (line.taxAmount || 0);
                    const unitEffectivePrice = line.quantity > 0 ? lineNetPaid / line.quantity : line.unitPrice;
                    const itemRefundAmount = currentQty * unitEffectivePrice;

                    return (
                      <div
                        key={line.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: '12px',
                          padding: '12px 14px',
                          background: currentQty > 0 ? 'rgba(234, 179, 8, 0.06)' : 'var(--bg-card-subtle, #f8fafc)',
                          border: currentQty > 0 ? '1px solid rgba(234, 179, 8, 0.4)' : '1px solid var(--border-color)',
                          borderRadius: '8px',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <div style={{ flex: '1 1 220px', minWidth: '200px' }}>
                          <div style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--text-main)' }}>
                            {line.product?.name}
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            SKU: {line.product?.sku} &bull; Harga: <strong>{fmtCurrency(line.unitPrice)}</strong>
                            {unitEffectivePrice !== line.unitPrice && (
                              <span style={{ marginLeft: '6px', color: 'var(--brand-ocean)', fontSize: '11px' }}>
                                (Net Efektif: {fmtCurrency(unitEffectivePrice)})
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                            <span className="badge badge-neutral" style={{ fontSize: '11px', padding: '2px 6px' }}>
                              Beli: {line.quantity}
                            </span>
                            {alreadyReturned > 0 && (
                              <span className="badge badge-warning" style={{ fontSize: '11px', padding: '2px 6px' }}>
                                Sudah Retur: -{alreadyReturned}
                              </span>
                            )}
                            <span
                              className={`badge ${remainingQty > 0 ? 'badge-success' : 'badge-neutral'}`}
                              style={{ fontSize: '11px', padding: '2px 6px' }}
                            >
                              Sisa Diterima: {remainingQty}
                            </span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          {remainingQty > 0 ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline"
                                style={{ width: '32px', height: '32px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}
                                onClick={() => {
                                  const next = Math.max(0, currentQty - 1);
                                  setReturnLines((prev) => ({ ...prev, [line.id]: next }));
                                }}
                              >
                                -
                              </button>
                              <input
                                type="number"
                                className="form-control form-control-sm"
                                min={0}
                                max={remainingQty}
                                value={currentQty}
                                onChange={(e) => {
                                  const val = Math.min(remainingQty, Math.max(0, Number(e.target.value) || 0));
                                  setReturnLines((prev) => ({ ...prev, [line.id]: val }));
                                }}
                                style={{ width: '64px', textAlign: 'center', fontWeight: 600, fontSize: '14px', height: '32px' }}
                              />
                              <button
                                type="button"
                                className="btn btn-sm btn-outline"
                                style={{ width: '32px', height: '32px', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}
                                onClick={() => {
                                  const next = Math.min(remainingQty, currentQty + 1);
                                  setReturnLines((prev) => ({ ...prev, [line.id]: next }));
                                }}
                              >
                                +
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-ghost"
                                style={{ fontSize: '11px', padding: '4px 8px', color: 'var(--brand-ocean)' }}
                                onClick={() => setReturnLines((prev) => ({ ...prev, [line.id]: remainingQty }))}
                              >
                                Max
                              </button>
                            </div>
                          ) : (
                            <span className="badge badge-neutral" style={{ fontSize: '11px', padding: '4px 8px' }}>
                              {locale === 'id' ? "Lunas Retur" : "Fully Returned"}
                            </span>
                          )}

                          {currentQty > 0 && (
                            <div style={{ textAlign: 'right', minWidth: '100px' }}>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Subtotal Retur:' : 'Return Subtotal:'}</div>
                              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-warning)' }}>
                                {fmtCurrency(itemRefundAmount)}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Total Refund Summary */}
                {(() => {
                  let totalQty = 0;
                  let totalVal = 0;
                  for (const line of selectedOrder.lines || []) {
                    const q = returnLines[line.id] || 0;
                    totalQty += q;
                    const lineNetPaid = (line.subtotal || 0) + (line.taxAmount || 0);
                    const unitEffectivePrice = line.quantity > 0 ? lineNetPaid / line.quantity : line.unitPrice;
                    totalVal += q * unitEffectivePrice;
                  }
                  if (totalQty === 0) return null;
                  return (
                    <div style={{ marginTop: '12px', padding: '10px 14px', background: 'rgba(234, 179, 8, 0.12)', border: '1px solid rgba(234, 179, 8, 0.3)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                        Total Pengembalian: <strong>{totalQty} item</strong>
                      </div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-warning)' }}>
                        {fmtCurrency(totalVal)}
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                  Metode Pengembalian Dana (Refund) <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <select
                  className="form-control"
                  value={refundMethod}
                  onChange={(e: any) => setRefundMethod(e.target.value)}
                  required
                >
                  <optgroup label={locale === 'id' ? "Metode Pembayaran (Master Data)" : "Payment Method (Master Data)"}>
                    {paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {pm.name} ({pm.type})
                      </option>
                    ))}
                    {paymentMethods.length === 0 && (
                      <>
                        <option value="CASH">{locale === 'id' ? "Tunai Langsung (Kas Laci Kasir)" : "Direct Cash (Cashier Drawer)"}</option>
                        <option value="TRANSFER">Transfer Bank</option>
                      </>
                    )}
                  </optgroup>
                  <optgroup label={locale === 'id' ? "Saldo Kredit Pelanggan" : "Customer Credit Balance"}>
                    <option value="CREDIT_NOTE">{locale === 'id' ? "Nota Kredit / Deposit Pelanggan (Credit Note)" : "Customer Credit Note / Deposit (Credit Note)"}</option>
                  </optgroup>
                </select>
                {refundMethod === 'CREDIT_NOTE' && (
                  <div style={{ fontSize: '12px', color: 'var(--brand-ocean)', marginTop: '4px' }}>
                    {locale === 'id' ? "Saldo akan diterbitkan sebagai Nota Kredit resmi dan otomatis tercatat di modul Nota Kredit Penjualan." : "The balance will be issued as an official Credit Note and recorded automatically in the Sales Credit Notes module."}
                  </div>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                  Alasan Retur Barang <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  className="form-control"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder={locale === 'id' ? "Contoh: Barang cacat fisik / rusak saat diterima / salah ukuran..." : "Example: Physically defective / damaged on arrival / wrong size..."}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                  {locale === 'id' ? 'Pilih Supervisor / Otorisator' : 'Supervisor / Authorizer'} <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <select
                  className="form-control"
                  value={returnSupervisorUserId}
                  onChange={(e) => setReturnSupervisorUserId(e.target.value)}
                  required
                >
                  <option value="">-- {locale === 'id' ? 'Pilih Supervisor yang Otorisasi' : 'Select Authorizing Supervisor'} --</option>
                  {supervisors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName} ({s.roles?.join(', ') || 'Supervisor'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                  PIN Supervisor (Otorisasi Retur) <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <input
                  type="password"
                  className="form-control"
                  value={returnSupervisorPin}
                  onChange={(e) => setReturnSupervisorPin(e.target.value)}
                  placeholder={locale === 'id' ? "Masukkan 4-6 digit PIN Supervisor..." : 'Enter 4-6 digit Supervisor PIN...'}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setReturnModalOpen(false)}>
                  {locale === 'id' ? "Batal" : "Cancel"}
                </button>
                <button type="submit" className="btn btn-warning" disabled={returning}>
                  {returning ? (locale === 'id' ? 'Memproses Retur...' : 'Processing Return...') : (locale === 'id' ? 'Konfirmasi Retur & Restok' : 'Confirm Return & Restock')}
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalPortal>

      {/* Receipt Modal */}
      <ModalPortal isOpen={receiptModalOpen} onClose={() => setReceiptModalOpen(false)}>
        <div className="card" style={{ maxWidth: '440px', width: '100%', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
          <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700 }}>{locale === 'id' ? 'Pratinjau Struk Kasir' : 'Receipt Preview'}</h3>
            <button className="btn btn-ghost" onClick={() => setReceiptModalOpen(false)}>✕</button>
          </div>

          {receiptLoading ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Memformat struk...' : 'Formatting receipt...'}</div>
          ) : receiptData && (
            <div id="receipt-thermal-print" className="printable-thermal" style={{
              fontFamily: 'var(--font-mono, monospace)',
              fontSize: '12px',
              backgroundColor: '#ffffff', /* printable thermal receipt */
              color: '#000000',
              padding: '18px 16px',
              borderRadius: '6px',
              whiteSpace: 'pre-wrap',
              lineHeight: 1.4,
              maxHeight: '65vh',
              overflowY: 'auto',
              border: '1px dashed #cbd5e1',
            }}>
              {receiptData.metadata?.copyLabel && (
                <div style={{ textAlign: 'center', fontWeight: 700, fontSize: '11px', border: '1px solid var(--border-color)', padding: '2px 6px', marginBottom: '8px', borderRadius: '4px' }}>
                  *** {receiptData.metadata.copyLabel} - REPRINT ***
                </div>
              )}
              {receiptData.metadata?.watermark && (
                <div style={{
                  textAlign: 'center',
                  fontWeight: 700,
                  fontSize: '12.5px',
                  padding: '6px 10px',
                  marginBottom: '10px',
                  borderRadius: '6px',
                  background: receiptData.metadata.watermark.includes('VOID') || receiptData.metadata.watermark.includes('REFUND')
                    ? 'var(--color-danger-bg)'
                    : 'var(--color-warning-bg)',
                  border: '1.5px dashed ' + (receiptData.metadata.watermark.includes('VOID') || receiptData.metadata.watermark.includes('REFUND') ? 'var(--color-danger)' : 'var(--color-warning)'),
                  color: receiptData.metadata.watermark.includes('VOID') || receiptData.metadata.watermark.includes('REFUND') ? 'var(--color-danger)' : 'var(--color-warning)',
                  letterSpacing: '0.5px',
                }}>
                  *** {receiptData.metadata.watermark} ***
                </div>
              )}

              {receiptData.header?.logoUrl && (
                <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                  <img
                    src={receiptData.header.logoUrl}
                    alt="Logo Outlet"
                    style={{
                      maxHeight: '52px',
                      maxWidth: '140px',
                      objectFit: 'contain',
                      filter: 'grayscale(100%) contrast(160%)', // Monokrom / Hitam Putih untuk Thermal Printer
                      margin: '0 auto',
                      display: 'block',
                    }}
                  />
                </div>
              )}

              <div style={{ textAlign: 'center', fontWeight: 700, fontSize: '15px', marginBottom: '3px' }}>
                {(receiptData.header?.storeName || receiptData.metadata?.outletName || 'RjPOS STORE').toUpperCase()}
              </div>

              {receiptData.header?.address && (
                <div style={{ textAlign: 'center', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px', lineHeight: 1.35 }}>
                  {receiptData.header.address}
                </div>
              )}

              {(receiptData.header?.phone || receiptData.header?.email) && (
                <div style={{ textAlign: 'center', fontSize: '10.5px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  {receiptData.header?.phone && <span>Tel: {receiptData.header.phone}</span>}
                  {receiptData.header?.phone && receiptData.header?.email && <span> &bull; </span>}
                  {receiptData.header?.email && <span>Email: {receiptData.header.email}</span>}
                </div>
              )}

              {receiptData.header?.website && (
                <div style={{ textAlign: 'center', fontSize: '10px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  {receiptData.header.website}
                </div>
              )}

              {receiptData.header?.receiptHeaderNotes && (
                <div style={{ textAlign: 'center', fontSize: '10.5px', fontStyle: 'italic', color: 'var(--text-muted)', marginBottom: '6px' }}>
                  {receiptData.header.receiptHeaderNotes}
                </div>
              )}
              <div style={{ borderBottom: '1px dashed var(--border-color)', margin: '8px 0' }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '11.5px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>No. Faktur:</span> <strong>{receiptData.metadata?.invoiceNumber || receiptData.metadata?.orderNumber || '-'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>No. Order:</span> <span>{receiptData.metadata?.orderNumber || '-'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Waktu:</span> <span>{fmtDate(receiptData.metadata?.date)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Kasir:</span> <span>{receiptData.metadata?.cashierName || 'Kasir'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Register:</span> <span>{receiptData.metadata?.registerName || 'POS 1'}</span>
                </div>
                {receiptData.metadata?.customerName && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Pelanggan:</span> <span>{receiptData.metadata.customerName}</span>
                  </div>
                )}
              </div>

              <div style={{ borderBottom: '1px dashed var(--border-color)', margin: '8px 0' }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {(() => {
                  const activeItemsList = (receiptData.items || []).filter((it: any) => Number(it.quantity ?? it.qty ?? 0) > 0);

                  if (activeItemsList.length === 0) {
                    return (
                      <div style={{
                        padding: '12px 8px',
                        textAlign: 'center',
                        color: 'var(--color-danger)',
                        background: 'var(--color-danger-bg)',
                        borderRadius: '6px',
                        fontSize: '11.5px',
                        fontWeight: 600,
                      }}>
                        Tidak Ada Item Aktif Tersisa<br />
                        <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: 400 }}>
                          {locale === 'id' ? "Seluruh barang pada transaksi ini telah diretur / dibatalkan (VOID)." : "All items in this transaction have been returned / voided (VOID)."}
                        </span>
                      </div>
                    );
                  }

                  return activeItemsList.map((it: any, idx: number) => {
                    const qty = Number(it.quantity ?? it.qty ?? 1);
                    const origQty = Number(it.originalQuantity ?? qty);
                    const retQty = Number(it.returnedQuantity ?? 0);
                    const price = Number(it.unitPrice ?? 0);
                    const lineTotal = Number(it.lineTotal ?? it.subtotal ?? qty * price);
                    const discount = Number(it.discountAmount ?? 0);

                    return (
                      <div key={idx} style={{ marginBottom: '4px' }}>
                        <div style={{ fontWeight: 600 }}>{it.name}</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)' }}>
                          <span>
                            {qty} {it.uom ? `${it.uom} ` : ''}x {fmtCurrency(price)}
                          </span>
                          <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                            {fmtCurrency(lineTotal)}
                          </span>
                        </div>
                        {it.comboItems && it.comboItems.length > 0 && (
                          <div style={{ paddingLeft: '8px', fontSize: '10.5px', color: 'var(--text-muted)' }}>
                            {it.comboItems.map((ci: any, cIdx: number) => (
                              <div key={cIdx}>• {ci.quantity}x {ci.name}</div>
                            ))}
                          </div>
                        )}
                        {retQty > 0 && (
                          <div style={{ fontSize: '10.5px', color: 'var(--color-danger)', fontWeight: 600 }}>
                            (Beli: {origQty}, Retur: -{retQty} → Sisa Aktif: {qty})
                          </div>
                        )}
                        {discount > 0 && (
                          <div style={{ fontSize: '10.5px', color: 'var(--color-danger)' }}>
                            (Diskon: -{fmtCurrency(discount)})
                          </div>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>

              <div style={{ borderBottom: '1px dashed var(--border-color)', margin: '8px 0' }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal:</span>
                  <span>{fmtCurrency(receiptData.financials?.subtotal ?? receiptData.subtotal ?? 0)}</span>
                </div>
                {(Number(receiptData.financials?.totalDiscount ?? receiptData.discount ?? 0)) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-danger)' }}>
                    <span>{locale === 'id' ? 'Diskon:' : 'Discount:'}</span>
                    <span>-{fmtCurrency(receiptData.financials?.totalDiscount ?? receiptData.discount)}</span>
                  </div>
                )}
                {(Number(receiptData.financials?.taxAmount ?? receiptData.tax ?? 0)) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--brand-ocean)' }}>
                    <span>Pajak (PPN):</span>
                    <span>+{fmtCurrency(receiptData.financials?.taxAmount ?? receiptData.tax)}</span>
                  </div>
                )}
                {(Number(receiptData.financials?.roundingAmount ?? receiptData.roundingAmount ?? 0)) !== 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Pembulatan:</span>
                    <span>{fmtCurrency(receiptData.financials?.roundingAmount ?? receiptData.roundingAmount)}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '14px', marginTop: '4px' }}>
                  <span>TOTAL NET:</span>
                  <span>{fmtCurrency(receiptData.financials?.total ?? receiptData.grandTotal ?? receiptData.totalAmount ?? 0)}</span>
                </div>
              </div>

              <div style={{ borderBottom: '1px dashed var(--border-color)', margin: '8px 0' }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '11.5px' }}>
                {receiptData.financials?.payments && receiptData.financials.payments.length > 0 ? (
                  receiptData.financials.payments.map((p: any, idx: number) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Bayar ({p.methodName || p.method || 'Cash'}):</span>
                      <span>{fmtCurrency(p.amount)}</span>
                    </div>
                  ))
                ) : receiptData.payments && receiptData.payments.length > 0 ? (
                  receiptData.payments.map((p: any, idx: number) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Bayar ({p.method || 'Cash'}):</span>
                      <span>{fmtCurrency(p.amount)}</span>
                    </div>
                  ))
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Bayar:</span>
                    <span>{fmtCurrency(receiptData.financials?.paidAmount ?? receiptData.paidAmount ?? 0)}</span>
                  </div>
                )}

                {(Number(receiptData.financials?.totalRefund ?? 0)) > 0 && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-danger)', fontWeight: 600 }}>
                      <span>{locale === 'id' ? 'Refund Retur (Uang Kembali):' : 'Return Refund (Money Back):'}</span>
                      <span>-{fmtCurrency(receiptData.financials?.totalRefund)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--brand-ocean)', fontWeight: 600 }}>
                      <span>Net Kas Diterima:</span>
                      <span>{fmtCurrency(Math.max(0, (Number(receiptData.financials?.paidAmount ?? 0) - Number(receiptData.financials?.totalRefund ?? 0))))}</span>
                    </div>
                  </>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                  <span>{locale === 'id' ? 'Kembalian Awal:' : 'Change:'}</span>
                  <span>{fmtCurrency(receiptData.financials?.changeAmount ?? receiptData.change ?? 0)}</span>
                </div>
              </div>

              <div style={{ textAlign: 'center', marginTop: '14px', fontSize: '11px', color: 'var(--text-muted)' }}>
                {receiptData.footer?.notes || (locale === 'id' ? '*** TERIMA KASIH ATAS KUNJUNGAN ANDA ***' : '*** THANK YOU FOR YOUR BUSINESS ***')}
              </div>
              <div style={{ textAlign: 'center', fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {receiptData.footer?.branding || 'Powered by RjPOS'}
              </div>
            </div>
          )}

          <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
            <button className="btn btn-ghost" onClick={() => setReceiptModalOpen(false)}>{t('common.close')}</button>
            <button className="btn btn-primary" onClick={handleDirectPrintReceipt}>{locale === 'id' ? 'Cetak Printer Termal' : 'Print Thermal Receipt'}</button>
          </div>
        </div>
      </ModalPortal>

      {/* ANM-34: TOP Authorization Modal (credit limit override / topTransaction policy) */}
      <ModalPortal isOpen={topAuthOpen} onClose={() => !topAuthSubmitting && setTopAuthOpen(false)}>
        <div className="card" style={{ maxWidth: '480px', width: '100%', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
          <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--color-warning)', marginBottom: '8px' }}>
            {topAuthInfo?.exceedsLimit
              ? (locale === 'id' ? 'Limit Kredit Terlampaui' : 'Credit Limit Exceeded')
              : (locale === 'id' ? 'Otorisasi Transaksi TOP' : 'TOP Transaction Authorization')}
          </h3>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
            {locale === 'id'
              ? 'Pesanan penjualan tempo (TOP) ini membutuhkan PIN dari approver yang ditetapkan di Pengaturan → Otorisasi dan memiliki akses ke outlet transaksi.'
              : 'This credit (TOP) sales order requires a PIN from an approver set in Settings → Authorization who has access to the transaction outlet.'}
          </p>

          {topAuthInfo && (
            <div style={{ border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '12px', marginBottom: '14px', fontSize: '13px', display: 'grid', gridTemplateColumns: '1fr auto', rowGap: '6px', columnGap: '12px', background: 'var(--bg-surface)' }}>
              {[
                [locale === 'id' ? 'Pelanggan' : 'Customer', topAuthInfo.customer?.name || '-'],
                [locale === 'id' ? 'Limit Kredit' : 'Credit Limit', `Rp ${Number(topAuthInfo.creditLimit || 0).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}`],
                [locale === 'id' ? 'Piutang Berjalan (termasuk SO TOP belum difakturkan)' : 'Outstanding (incl. uninvoiced TOP orders)', `Rp ${Number(topAuthInfo.currentDebt || 0).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}`],
                [locale === 'id' ? 'Order Ini' : 'This Order', `Rp ${Number(topAuthInfo.newOrderAmount || 0).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}`],
              ].map(([label, value]) => (
                <React.Fragment key={label}>
                  <span style={{ color: 'var(--text-muted)' }}>{label}</span>
                  <strong style={{ color: 'var(--text-main)', textAlign: 'right' }}>{value}</strong>
                </React.Fragment>
              ))}
              {topAuthInfo.exceedsLimit && (
                <>
                  <span style={{ color: 'var(--color-danger)', fontWeight: 600 }}>{locale === 'id' ? 'Kelebihan Limit' : 'Over Limit'}</span>
                  <strong style={{ color: 'var(--color-danger)', textAlign: 'right' }}>
                    Rp {Number(topAuthInfo.excessAmount || 0).toLocaleString(locale === 'id' ? 'id-ID' : 'en-US')}
                  </strong>
                </>
              )}
            </div>
          )}

          {topAuthMessage && (
            <div style={{ fontSize: '12px', color: 'var(--color-danger)', marginBottom: '14px', lineHeight: 1.5 }}>
              {topAuthMessage}
            </div>
          )}

          <form onSubmit={handleSubmitTopAuthorization} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                {locale === 'id' ? 'PIN Approver TOP' : 'TOP Approver PIN'} <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <input
                type="password"
                className="form-control"
                autoFocus
                autoComplete="off"
                value={topAuthPin}
                onChange={(e) => setTopAuthPin(e.target.value)}
                placeholder={locale === 'id' ? 'Masukkan PIN approver...' : 'Enter approver PIN...'}
                required
              />
              {Array.isArray(topAuthInfo?.allowedTopRoles) && topAuthInfo.allowedTopRoles.length > 0 && (
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                  {locale === 'id' ? 'Peran yang berhak: ' : 'Authorized roles: '}{topAuthInfo.allowedTopRoles.join(', ')}
                </p>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
              <button type="button" className="btn btn-ghost" disabled={topAuthSubmitting} onClick={() => setTopAuthOpen(false)}>
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary" disabled={topAuthSubmitting}>
                {topAuthSubmitting
                  ? (locale === 'id' ? 'Memverifikasi...' : 'Verifying...')
                  : (locale === 'id' ? 'Otorisasi & Buat Pesanan' : 'Authorize & Create Order')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Void Modal */}
      <ModalPortal isOpen={voidModalOpen} onClose={() => setVoidModalOpen(false)}>
        <div className="card" style={{ maxWidth: '480px', width: '100%', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
          <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--color-danger)', marginBottom: '8px' }}>
            {locale === 'id' ? 'Otorisasi Void Transaksi Kasir' : 'Cashier Transaction Void Authorization'}
          </h3>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
            {locale === 'id'
              ? 'Membatalkan transaksi akan merestorasi stok barang kembali ke gudang dan membatalkan status pembayaran. Membutuhkan verifikasi PIN Supervisor.'
              : 'Voiding this transaction will restore inventory back to warehouse and cancel payment status. Requires Supervisor PIN verification.'}
          </p>

          <form onSubmit={handleVoidOrder} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                {locale === 'id' ? 'Alasan Pembatalan (Void)' : 'Void Reason'} <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <input
                type="text"
                className="form-control"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder={locale === 'id' ? 'Contoh: Kesalahan input kasir / pelanggan batal bayar...' : 'e.g. Cashier input mistake / customer cancelled payment...'}
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                {locale === 'id' ? 'Pilih Supervisor / Otorisator' : 'Supervisor / Authorizer'} <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <select
                className="form-control"
                value={voidSupervisorUserId}
                onChange={(e) => setVoidSupervisorUserId(e.target.value)}
                required
              >
                <option value="">-- {locale === 'id' ? 'Pilih Supervisor yang Otorisasi' : 'Select Authorizing Supervisor'} --</option>
                {supervisors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} ({s.roles?.join(', ') || 'Supervisor'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                {locale === 'id' ? 'PIN Supervisor (Otorisasi)' : 'Supervisor PIN (Authorization)'} <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <input
                type="password"
                className="form-control"
                value={voidSupervisorPin}
                onChange={(e) => setVoidSupervisorPin(e.target.value)}
                placeholder={locale === 'id' ? 'Masukkan 4-6 digit PIN Supervisor...' : 'Enter 4-6 digit Supervisor PIN...'}
                required
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setVoidModalOpen(false)}>
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-danger" disabled={voiding}>
                {voiding ? (locale === 'id' ? 'Membatalkan Transaksi...' : 'Canceling Transaction...') : (locale === 'id' ? 'Konfirmasi VOID' : 'Confirm VOID')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Return Detail Modal */}
      <ModalPortal isOpen={returnDetailModalOpen && !!selectedReturn} onClose={() => setReturnDetailModalOpen(false)}>
        {selectedReturn && (
          <div className="card" style={{ maxWidth: '700px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--color-warning)' }}>
                  {locale === 'id' ? "Detail Retur & Refund Penjualan" : "Sales Return & Refund Details"}
                </h2>
                <span className="badge badge-warning" style={{ fontFamily: 'var(--font-mono)' }}>
                  {selectedReturn.returnNumber || `#RET-${selectedReturn.id?.slice(-6)}`}
                </span>
              </div>
              <button className="btn btn-ghost" onClick={() => setReturnDetailModalOpen(false)}>✕</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Detail Info Grid */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '12px',
                padding: '14px',
                backgroundColor: 'var(--bg-secondary)',
                borderRadius: '6px'
              }}>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>No. Order Rujukan</div>
                  <strong style={{ fontFamily: 'var(--font-mono)' }}>{selectedReturn.salesOrder?.orderNumber || '-'}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Waktu Retur' : 'Return Time'}</div>
                  <strong>{fmtDate(selectedReturn.createdAt)}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Pelanggan" : "Customer"}</div>
                  <strong>{selectedReturn.salesOrder?.customer?.name || (locale === 'id' ? 'Pelanggan Umum' : 'Walk-in Customer')}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Metode Refund</div>
                  <strong style={{ color: 'var(--brand-ocean)' }}>
                    {selectedReturn.refundMethod === 'CREDIT_NOTE'
                      ? 'Nota Kredit (Credit Note)'
                      : selectedReturn.refundMethod === 'TRANSFER'
                      ? 'Transfer Bank'
                      : selectedReturn.refundPaymentMethod?.name || (locale === 'id' ? 'Tunai (Kas Kasir)' : 'Cash (Cashier Drawer)')}
                  </strong>
                  {selectedReturn.creditNoteNumber && (
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      CN #: {selectedReturn.creditNoteNumber}
                    </div>
                  )}
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Dibuat Oleh (Kasir)' : 'Created By (Cashier)'}</div>
                  <strong>{selectedReturn.cashier?.displayName || (locale === 'id' ? 'Kasir' : 'Cashier')}</strong>
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Otorisasi Supervisor' : 'Supervisor Authorization'}</div>
                  <strong>{selectedReturn.authorizedBySupervisor?.displayName || selectedReturn.authorizedBySupervisor?.email || 'Supervisor'}</strong>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Alasan Retur' : 'Return Reason'}</div>
                  <strong style={{ color: 'var(--text-main)' }}>{selectedReturn.reason || (locale === 'id' ? 'Tidak ada alasan dicatat' : 'No reason recorded')}</strong>
                </div>
              </div>

              {/* Returned Items Table */}
              <div>
                <h4 style={{ fontSize: '14px', fontWeight: 700, marginBottom: '8px' }}>{locale === 'id' ? "Rincian Barang yang Dikembalikan" : "Returned Item Details"}</h4>
                <div style={{ border: '1px solid var(--border-color)', borderRadius: '6px', overflow: 'hidden' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                        <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Qty Retur' : 'Return Qty'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal Refund' : 'Refund Subtotal'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedReturn.lines && selectedReturn.lines.length > 0 ? (
                        selectedReturn.lines.map((l: any, idx: number) => (
                          <tr key={l.id || idx}>
                            <td>
                              <strong>{l.product?.name || 'Produk'}</strong>
                              {l.product?.sku && (
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SKU: {l.product?.sku}</div>
                              )}
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--color-danger)' }}>
                              {l.quantity}
                            </td>
                            <td style={{ textAlign: 'right' }}>{fmtCurrency(l.unitPrice)}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-danger)' }}>
                              {fmtCurrency(l.subtotal || (l.unitPrice * l.quantity))}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} style={{ textAlign: 'center', padding: '16px', color: 'var(--text-muted)' }}>
                            {locale === 'id' ? "Tidak ada detail rincian barang." : "No item details."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Total Refund Summary */}
              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                backgroundColor: 'var(--bg-secondary)', padding: '12px 16px', borderRadius: '6px',
                borderLeft: '4px solid var(--color-danger)'
              }}>
                <div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Total Nominal Refund</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Jumlah dana yang dikembalikan ke pelanggan" : "Amount refunded to the customer"}</div>
                </div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--color-danger)' }}>
                  {fmtCurrency(selectedReturn.refundAmount || selectedReturn.totalAmount || (selectedReturn.lines ? selectedReturn.lines.reduce((s: number, l: any) => s + (l.subtotal || (l.unitPrice * l.quantity) || 0), 0) : 0))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setReturnDetailModalOpen(false)}>
                  {locale === 'id' ? "Tutup" : "Close"}
                </button>
              </div>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}

export default function SalesOrdersPage() {
  const { locale } = useI18n();
  return (
    <Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-muted)' }}>{locale === 'id' ? 'Memuat Riwayat Penjualan...' : 'Loading Sales History...'}</div>}>
      <SalesOrdersContent />
    </Suspense>
  );
}
