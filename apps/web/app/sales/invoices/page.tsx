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

interface TaxOption {
  id: string;
  name: string;
  code: string;
  rate: number;
  scope?: string;
  isDefault?: boolean;
}

interface CustomerItem {
  id: string;
  name: string;
  code: string;
  phone?: string;
  email?: string;
  creditLimit: number;
  allowTop: boolean;
  paymentTerm?: { name: string; dueDays: number };
}

interface ProductItem {
  id: string;
  code?: string;
  name: string;
  sku: string;
  baseSellingPrice?: number;
  sellingPrice?: number;
  price?: number;
  baseUom?: { id?: string; name?: string; code?: string };
  uom?: { id?: string; name?: string; code?: string };
}

interface SalesInvoiceItem {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string;
  status: 'PAID' | 'PARTIALLY_PAID' | 'UNPAID' | 'OVERDUE' | 'CANCELLED';
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  notes?: string;
  outlet?: { id: string; name: string };
  customer?: { id: string; name: string; phone?: string; email?: string; creditLimit?: number; allowTop?: boolean };
  lines?: {
    id: string;
    product?: { id: string; name: string; sku: string; baseUom?: { code: string; name: string } };
    uom?: { name: string; code?: string };
    quantity: number;
    unitPrice: number;
    taxAmount: number;
    subtotal: number;
  }[];
  salesOrder?: {
    cashier?: { id?: string; displayName?: string };
  };
  payments?: {
    id: string;
    paymentNumber: string;
    referenceNumber?: string;
    amount: number;
    paymentDate: string;
    paymentMethod?: { id?: string; name: string; type: string };
    cashier?: { id?: string; displayName?: string };
    notes?: string;
  }[];
  customerDebts?: {
    id: string;
    remainingAmount: number;
    status: string;
    dueDate?: string;
  }[];
  creditNotes?: {
    id: string;
    creditNoteNumber: string;
    totalAmount: number;
  }[];
}

interface NewLineItem {
  productId: string;
  lotId?: string;
  quantity: number | '';
  unitPrice: number | '';
  taxRate: number;
  discountAmount: number | '';
}

function SalesInvoicesContent() {
  const { locale, t } = useI18n();
  const { toast } = useToast();
  const { activeOutlet, activeWarehouse } = useAuth();
  const [invoices, setInvoices] = useState<SalesInvoiceItem[]>([]);
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [productLotsMap, setProductLotsMap] = useState<Record<string, any[]>>({});
  const [productPolicyMap, setProductPolicyMap] = useState<Record<string, string>>({});
  const [outlets, setOutlets] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [taxes, setTaxes] = useState<TaxOption[]>([]);
  const [loading, setLoading] = useState(true);


  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Detail Modal
  const [selectedInvoice, setSelectedInvoice] = useState<SalesInvoiceItem | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  // Create Modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    outletId: '',
    warehouseId: '',
    customerId: '',
    termsOfPayment: 'NET_30',
    dueDate: '',
    notes: '',
    paymentMethodId: '',
    paidAmount: 0,
    otpCode: '',
  });

  const [formLines, setFormLines] = useState<NewLineItem[]>([
    { productId: '', quantity: 1, unitPrice: 0, taxRate: 11, discountAmount: 0 },
  ]);

  // OTP State for TOP authorization
  const [otpSent, setOtpSent] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpPreview, setOtpPreview] = useState('');
  const [topOtpRequired, setTopOtpRequired] = useState(false);
  const [creating, setCreating] = useState(false);

  const showNotification = (type: 'success' | 'error', message: string) => {
    if (type === 'success') toast.success(message);
    else toast.error(message);
  };

  const salesTaxes = taxes.filter(
    (tax) => !tax.scope || tax.scope === 'SALES' || tax.scope === 'BOTH',
  );
  const defaultSalesTax = salesTaxes.find((tax) => tax.isDefault);
  const latestReqIdRef = useRef(0);

  const loadData = async () => {
    const reqId = ++latestReqIdRef.current;
    try {
      setLoading(true);
      const invUrl = '/pos/invoices';

      const [invRes, custRes, prodRes, outRes, whRes, pmRes, smtpRes, taxRes] = await Promise.all([
        api.get<SalesInvoiceItem[]>(invUrl).catch(() => []),
        api.get<CustomerItem[]>('/contacts/customers?limit=200').catch(() => []),
        api.get<{ items: ProductItem[] }>('/catalog/products?limit=300').catch(() => ({ items: [] })),
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<any[]>('/company/warehouses').catch(() => []),
        api.get<any[]>('/company/payment-methods').catch(() => []),
        api.get<any>('/company/smtp-config').catch(() => null),
        api.get<TaxOption[]>('/company/taxes').catch(() => []),
      ]);

      const invList = Array.isArray(invRes) ? invRes : (invRes as any)?.data || [];
      const custList = Array.isArray(custRes) ? custRes : (custRes as any)?.data || [];
      const prodList = prodRes.items || (Array.isArray(prodRes) ? prodRes : (prodRes as any)?.data || []);
      const outList = Array.isArray(outRes) ? outRes : (outRes as any)?.data || [];
      const whList = Array.isArray(whRes) ? whRes : (whRes as any)?.data || [];
      const pmList = Array.isArray(pmRes) ? pmRes : (pmRes as any)?.data || [];
      const taxList = Array.isArray(taxRes) ? taxRes : (taxRes as any)?.data || [];

      setInvoices(invList);
      setCustomers(custList);
      setProducts(prodList);
      setOutlets(outList);
      setWarehouses(whList);
      setPaymentMethods(pmList);
      setTaxes(taxList);

      if (smtpRes) {
        setTopOtpRequired(Boolean(smtpRes.topOtpEnabled));
      }

      const targetOutletId = activeOutlet?.id && activeOutlet.id !== 'ALL' ? activeOutlet.id : (outList[0]?.id || '');
      const filteredWh = whList.filter((w: any) => !targetOutletId || !w.outletId || w.outletId === targetOutletId);
      const availableWh = filteredWh.length > 0 ? filteredWh : whList;
      const targetWhId = (activeWarehouse?.id && availableWh.some((w: any) => w.id === activeWarehouse.id))
        ? activeWarehouse.id
        : (availableWh[0]?.id || '');

      if (reqId === latestReqIdRef.current) {
        setCreateForm((p) => ({
          ...p,
          outletId: targetOutletId,
          warehouseId: (p.warehouseId && availableWh.some((w: any) => w.id === p.warehouseId)) ? p.warehouseId : targetWhId,
        }));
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
    const handleOutletChanged = () => {
      setCreateModalOpen(false);
      setDetailModalOpen(false);
      setSelectedInvoice(null);
      loadData();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  const handleOpenCreateModal = () => {
    if (activeOutlet && activeOutlet.id === 'ALL') {
      showNotification('error', locale === 'id' ? 'Silakan pilih spesifik cabang outlet pada header (bukan Semua Outlet) sebelum membuat Faktur Kredit TOP.' : 'Please select a specific outlet in the header before creating a TOP Invoice.');
      return;
    }
    const targetOutletId = activeOutlet?.id && activeOutlet.id !== 'ALL' ? activeOutlet.id : (outlets[0]?.id || '');
    const filteredWh = warehouses.filter((w: any) => !targetOutletId || !w.outletId || w.outletId === targetOutletId);
    const availableWh = filteredWh.length > 0 ? filteredWh : warehouses;
    const targetWhId = (activeWarehouse?.id && availableWh.some((w: any) => w.id === activeWarehouse.id))
      ? activeWarehouse.id
      : (availableWh[0]?.id || '');

    setCreateForm((p) => ({
      ...p,
      outletId: targetOutletId,
      warehouseId: targetWhId,
    }));
    setCreateModalOpen(true);
  };

  const loadLotsForProduct = async (prodId: string, customWhId?: string) => {
    if (!prodId) return;
    try {
      const res = await api.get<any>(`/inventory/products/${prodId}/warehouses-stock`);
      const whId = customWhId || createForm.warehouseId || activeWarehouse?.id;
      const targetWh = res?.warehouses?.find((w: any) => w.id === whId) || res?.warehouses?.[0];
      const lots = targetWh?.lots || [];
      setProductLotsMap((prev) => ({ ...prev, [prodId]: lots }));
      setProductPolicyMap((prev) => ({ ...prev, [prodId]: targetWh?.allocationPolicy ?? 'FIFO' }));
    } catch {
      setProductLotsMap((prev) => ({ ...prev, [prodId]: [] }));
    }
  };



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

  const handleSendOtp = async () => {
    if (!createForm.customerId) {
      showNotification('error', 'Pilih pelanggan terlebih dahulu');
      return;
    }
    setOtpLoading(true);
    try {
      const res: any = await api.post('/finance/credit-otp/request', {
        customerId: createForm.customerId,
      });
      setOtpSent(true);
      setOtpPreview(res.previewOtp || '');
      showNotification('success', res.message || 'Kode OTP telah dikirimkan');
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal mengirim kode OTP');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!createForm.otpCode.trim()) {
      showNotification('error', 'Masukkan kode OTP 6-digit');
      return;
    }
    setOtpLoading(true);
    try {
      const res: any = await api.post('/finance/credit-otp/verify', {
        customerId: createForm.customerId,
        otpCode: createForm.otpCode,
      });
      if (res.verified) {
        setOtpVerified(true);
        showNotification('success', 'Otorisasi TOP OTP Berhasil diverifikasi!');
      } else {
        showNotification('error', res.message || 'Kode OTP tidak valid');
      }
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal memverifikasi OTP');
    } finally {
      setOtpLoading(false);
    }
  };

  const calculateFormTotal = () => {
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

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.outletId || !createForm.warehouseId) {
      showNotification('error', 'Pilih Outlet dan Gudang terlebih dahulu');
      return;
    }

    const validLines = formLines
      .filter((l) => l.productId && Number(l.quantity) > 0)
      .map((l) => {
        const prod = products.find((p) => p.id === l.productId);
        return {
          productId: l.productId,
          lotId: l.lotId || undefined,
          uomId: (prod as any)?.baseUomId || (prod as any)?.uomId || (prod as any)?.baseUom?.id || undefined,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice) || 0,
          taxRate: Number(l.taxRate) || 0,
          discountAmount: Number(l.discountAmount) || 0,
        };
      });


    if (validLines.length === 0) {
      showNotification('error', 'Tambahkan minimal 1 baris barang dengan quantity > 0');
      return;
    }

    // Faktur ini khusus TOP — selalu wajib customer
    if (!createForm.customerId) {
      showNotification('error', 'Faktur kredit TOP wajib memilih Pelanggan terdaftar');
      return;
    }
    if (topOtpRequired && !otpVerified) {
      showNotification('error', 'Transaksi TOP membutuhkan verifikasi OTP dari pelanggan sebelum faktur dapat diterbitkan (diwajibkan oleh Kebijakan Keamanan Perusahaan)');
      return;
    }

    setCreating(true);
    try {
      const payload = {
        outletId: createForm.outletId,
        warehouseId: createForm.warehouseId,
        customerId: createForm.customerId || undefined,
        termsOfPayment: createForm.termsOfPayment,
        dueDate: createForm.dueDate || undefined,
        notes: createForm.notes,
        lines: validLines,
        paymentMethodId: createForm.paidAmount > 0 ? createForm.paymentMethodId : undefined,
        paidAmount: Number(createForm.paidAmount) || 0,
        otpCode: createForm.otpCode || undefined,
      };

      const res: any = await api.post('/pos/invoices', payload);
      showNotification('success', `Faktur Penjualan #${res.invoiceNumber} berhasil diterbitkan!`);
      setCreateModalOpen(false);
      // Reset form
      setCreateForm((p) => ({ ...p, customerId: '', paidAmount: 0, otpCode: '', notes: '' }));
      setFormLines([{ productId: '', quantity: 1, unitPrice: 0, taxRate: defaultSalesTax ? Number(defaultSalesTax.rate) : 11, discountAmount: 0 }]);
      setOtpSent(false);
      setOtpVerified(false);
      setOtpPreview('');
      await loadData();
    } catch (err: any) {
      showNotification('error', err.message || 'Gagal menerbitkan faktur penjualan');
    } finally {
      setCreating(false);
    }
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const fmtCurrency = (v: number) => `Rp ${Number(v || 0).toLocaleString(currencyLocale)}`;
  const fmtDate = (d?: string) =>
    d ? new Date(d).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'medium' }) : '-';

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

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

  const totalArOutstanding = invoices.reduce((s, o) => s + Number(o.outstandingAmount || 0), 0);
  const totalUnpaidCount = invoices.filter((o) => o.status === 'UNPAID' || o.status === 'PARTIALLY_PAID').length;
  const totalPaidVolume = invoices.reduce((s, o) => s + Number(o.paidAmount || 0), 0);

  const filteredInvoices = invoices.filter((o) => {
    if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      o.invoiceNumber.toLowerCase().includes(q) ||
      o.customer?.name?.toLowerCase().includes(q) ||
      o.outlet?.name?.toLowerCase().includes(q)
    );
  });

  const paginatedInvoices = filteredInvoices.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const selectedCustomerObj = customers.find((c) => c.id === createForm.customerId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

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
            {t('sales.invoicesSubtitle')}
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px' }}>
          <Link href="/sales/payments" className="btn btn-secondary">
            {t('sales.recordPayment')}
          </Link>
          <button type="button" className="btn btn-primary" onClick={handleOpenCreateModal}>
            {t('sales.createInvoice')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {t('sales.kpiOutstandingAr')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--color-warning)' }}>{fmtCurrency(totalArOutstanding)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('sales.kpiOutstandingArDesc')}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {t('sales.kpiPendingInvoices')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--brand-ocean)' }}>{totalUnpaidCount} {locale === 'id' ? 'Faktur' : 'Invoices'}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('sales.kpiPendingInvoicesDesc')}</div>
        </div>
        <div className="card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '4px' }}>
            {t('sales.kpiCollectedPayments')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '20px', color: 'var(--color-success)' }}>{fmtCurrency(totalPaidVolume)}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('sales.kpiCollectedPaymentsDesc')}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="form-control"
            placeholder={locale === 'id' ? 'Cari no faktur, pelanggan, outlet...' : 'Search invoice no, customer, outlet...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: '350px' }}
          />

          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            {['ALL', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERDUE'].map((st) => (
              <button
                key={st}
                type="button"
                className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-ghost'}`}
                style={{ border: statusFilter === st ? 'none' : '1px solid var(--border-color)' }}
                onClick={() => setStatusFilter(st)}
              >
                {st === 'ALL' ? t('sales.allStatuses') : st}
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
                <th>{t('sales.dueDate')}</th>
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
                paginatedInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <strong style={{ fontFamily: 'var(--font-mono)' }}>{inv.invoiceNumber}</strong>
                    </td>
                    <td>{fmtDate(inv.invoiceDate)}</td>
                    <td>
                      <span style={{ color: inv.outstandingAmount > 0 && inv.dueDate && new Date(inv.dueDate) < new Date() ? 'var(--color-danger)' : 'inherit' }}>
                        {fmtDate(inv.dueDate)}
                      </span>
                    </td>
                    <td>
                      <strong>{inv.customer?.name || 'Pelanggan Umum'}</strong>
                      {inv.customer?.allowTop && (
                        <span className="badge badge-neutral" style={{ fontSize: '10px', marginLeft: '4px' }}>TOP Aktif</span>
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
                            : 'badge-neutral'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                      {fmtCurrency(inv.totalAmount)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: inv.outstandingAmount > 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                      {fmtCurrency(inv.outstandingAmount)}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <ActionMenu
                        items={[
                          {
                            label: 'Detail Faktur',
                            icon: '🔍',
                            onClick: () => openDetail(inv.id),
                          },
                          {
                            label: 'Catat Pelunasan',
                            icon: '💳',
                            href: `/sales/payments?invoiceId=${inv.id}`,
                            hidden: inv.status === 'PAID' || inv.status === 'CANCELLED',
                          },
                          {
                            label: 'Cetak Faktur',
                            icon: '🖨️',
                            onClick: () => {
                              openDetail(inv.id);
                              setTimeout(() => window.print(), 500);
                            },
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

        {/* Standardized Pagination */}
        <Pagination
          currentPage={currentPage}
          totalItems={filteredInvoices.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="faktur"
        />
      </div>

      {/* Invoice Detail Modal */}
      <ModalPortal isOpen={detailModalOpen} onClose={() => setDetailModalOpen(false)}>
        <div className="card" style={{ maxWidth: '800px', width: '96vw', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)', margin: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 700 }}>Faktur Penjualan #{selectedInvoice?.invoiceNumber}</h2>
                <span className={`badge ${selectedInvoice?.status === 'PAID' ? 'badge-success' : 'badge-warning'}`}>
                  {selectedInvoice?.status}
                </span>
              </div>
              <button className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>✕</button>
            </div>

            {detailLoading ? (
              <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>Memuat detail faktur...</div>
            ) : selectedInvoice && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', padding: '12px', backgroundColor: 'var(--bg-secondary)', borderRadius: '6px' }}>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Pelanggan</div>
                    <strong>{selectedInvoice.customer?.name || 'Pelanggan Umum'}</strong>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{selectedInvoice.customer?.phone || selectedInvoice.customer?.email}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Tanggal Faktur</div>
                    <strong>{fmtDate(selectedInvoice.invoiceDate)}</strong>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Jatuh Tempo</div>
                    <strong>{fmtDate(selectedInvoice.dueDate)}</strong>
                  </div>
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Sisa Tagihan (Piutang)</div>
                    <strong style={{ color: selectedInvoice.outstandingAmount > 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                      {fmtCurrency(selectedInvoice.outstandingAmount)}
                    </strong>
                  </div>
                </div>

                {/* Line Items */}
                <div>
                  <h4 style={{ fontSize: '14px', marginBottom: '8px' }}>Rincian Barang</h4>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Produk' : 'Product'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Qty' : 'Qty'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Harga Satuan' : 'Unit Price'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Pajak' : 'Tax'}</th>
                        <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Subtotal' : 'Subtotal'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedInvoice.lines?.map((l) => (
                        <tr key={l.id}>
                          <td>
                            <strong>{l.product?.name}</strong>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>SKU: {l.product?.sku}</div>
                          </td>
                          <td style={{ textAlign: 'right' }}>{Number(l.quantity).toLocaleString()}</td>
                          <td style={{ textAlign: 'right' }}>{fmtCurrency(l.unitPrice)}</td>
                          <td style={{ textAlign: 'right' }}>{fmtCurrency(l.taxAmount)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtCurrency(l.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Payments */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <h4 style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>
                      {locale === 'id' ? 'Riwayat Pembayaran Faktur' : 'Invoice Payment History'}
                    </h4>
                    {selectedInvoice.paidAmount > 0 && (
                      <span className="badge badge-success" style={{ fontWeight: 700 }}>
                        {locale === 'id' ? `Total Terbayar: ${fmtCurrency(selectedInvoice.paidAmount)}` : `Paid: ${fmtCurrency(selectedInvoice.paidAmount)}`}
                      </span>
                    )}
                  </div>
                  {selectedInvoice.payments && selectedInvoice.payments.length > 0 ? (
                    <div className="table-responsive" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
                      <table className="table" style={{ margin: 0, fontSize: '13px' }}>
                        <thead>
                          <tr>
                            <th>{locale === 'id' ? 'No. Pembayaran / Ref' : 'Payment # / Ref'}</th>
                            <th>{locale === 'id' ? 'Tanggal Bayar' : 'Payment Date'}</th>
                            <th>{locale === 'id' ? 'Metode Pembayaran' : 'Payment Method'}</th>
                            <th>{locale === 'id' ? 'Kasir / Penerima' : 'Cashier / Receiver'}</th>
                            <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Nominal Dibayar' : 'Payment Amount'}</th>
                            <th>{locale === 'id' ? 'Catatan' : 'Notes'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedInvoice.payments.map((p) => (
                            <tr key={p.id}>
                              <td>
                                <strong style={{ fontFamily: 'var(--font-mono)' }}>{p.paymentNumber}</strong>
                                {p.referenceNumber && (
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Ref: {p.referenceNumber}</div>
                                )}
                              </td>
                              <td>{fmtDate(p.paymentDate)}</td>
                              <td>
                                <span className="badge badge-info" style={{ fontWeight: 600 }}>
                                  {p.paymentMethod?.name || 'Cash'}
                                </span>
                              </td>
                              <td style={{ fontSize: '12px' }}>
                                {p.cashier?.displayName || selectedInvoice.salesOrder?.cashier?.displayName || '-'}
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--color-success)' }}>
                                {fmtCurrency(p.amount)}
                              </td>
                              <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                                {p.notes || '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div style={{ padding: '16px', textAlign: 'center', background: 'var(--bg-secondary)', borderRadius: '6px', fontSize: '13px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? 'Belum ada riwayat pembayaran untuk faktur ini.' : 'No payment records found for this invoice.'}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                    🖨️ Cetak Faktur (Invoice)
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setDetailModalOpen(false)}>
                    Tutup
                  </button>
                </div>
              </div>
          )}
        </div>
      </ModalPortal>

      {/* Create Invoice Modal */}
      <ModalPortal isOpen={createModalOpen} onClose={() => setCreateModalOpen(false)}>
        {createModalOpen && (
          <div className="card" style={{ maxWidth: '850px', width: '96vw', maxHeight: '90vh', overflowY: 'auto', padding: '24px', boxShadow: 'var(--shadow-xl)', margin: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700 }}>📋 Buat Faktur Kredit TOP Baru</h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '6px' }}>
                  Terbitkan faktur penjualan dengan syarat pembayaran bertempo (NET 7 / 14 / 30 / 60 hari atau Rekap Bulanan) dan otorisasi OTP pelanggan.
                </p>
                <div style={{ fontSize: '12px', padding: '6px 10px', backgroundColor: 'rgba(59,130,246,0.08)', borderLeft: '3px solid var(--brand-ocean)', borderRadius: '4px', color: 'var(--text-muted)' }}>
                  💡 Untuk penjualan <strong>COD / bayar langsung</strong>, gunakan menu{' '}
                  <Link href="/sales/orders" style={{ color: 'var(--brand-ocean)', fontWeight: 600 }} onClick={() => setCreateModalOpen(false)}>Penjualan Direct (Back-Office Order)</Link>.
                </div>
              </div>
              <button className="btn btn-ghost" onClick={() => setCreateModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleCreateInvoice} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Outlet, Warehouse, Customer */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', alignItems: 'center' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>
                    Outlet (Mengikuti Header)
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
                      🏪 {outlets.find((o) => o.id === createForm.outletId)?.name || activeOutlet?.name || 'Outlet'}
                    </span>
                    <span className="badge badge-primary" style={{ fontSize: '10px', padding: '2px 6px' }}>🔒 Otomatis</span>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    Gudang Pengeluaran <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <select
                    className="form-control"
                    value={createForm.warehouseId}
                    onChange={(e) => {
                      const newWhId = e.target.value;
                      setCreateForm({ ...createForm, warehouseId: newWhId });
                      formLines.forEach((l) => {
                        if (l.productId) loadLotsForProduct(l.productId, newWhId);
                      });
                    }}

                    required
                  >
                    {(() => {
                      const outletWhs = warehouses.filter((w) => !createForm.outletId || !w.outletId || w.outletId === createForm.outletId);
                      const displayWhs = outletWhs.length > 0 ? outletWhs : warehouses;
                      return displayWhs.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} {w.isDefault ? '(Gudang Utama)' : ''}
                        </option>
                      ));
                    })()}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    Pelanggan / Customer <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <SearchableSelect
                    options={customers.map((c) => ({
                      value: c.id,
                      label: `👤 ${c.name}`,
                      subLabel: `${c.allowTop ? `✓ TOP (Plafon: ${fmtCurrency(c.creditLimit)})` : 'Belum aktif TOP'}${c.phone ? ` • 📞 ${c.phone}` : ''}`,
                    }))}
                    value={createForm.customerId}
                    onChange={(val) => {
                      setCreateForm({ ...createForm, customerId: val });
                      setOtpSent(false);
                      setOtpVerified(false);
                    }}
                    placeholder="-- Pilih / Cari Pelanggan --"
                    searchPlaceholder="Cari nama atau no. telepon pelanggan..."
                    required
                  />
                </div>
              </div>

              {/* TOP Terms & Due Date */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    Syarat Pembayaran (TOP) <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <select
                    className="form-control"
                    value={createForm.termsOfPayment}
                    onChange={(e) => setCreateForm({ ...createForm, termsOfPayment: e.target.value })}
                    required
                  >
                    <option value="NET_7">📅 NET 7 — Jatuh Tempo 7 Hari</option>
                    <option value="NET_14">📅 NET 14 — Jatuh Tempo 14 Hari</option>
                    <option value="NET_30">📅 NET 30 — Jatuh Tempo 30 Hari</option>
                    <option value="NET_60">📅 NET 60 — Jatuh Tempo 60 Hari</option>
                    <option value="MONTHLY_RECAP">🗓️ Rekap Tagihan Bulanan (Akhir Bulan)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                    Tanggal Jatuh Tempo Khusus (Opsional)
                  </label>
                  <input
                    type="date"
                    className="form-control"
                    value={createForm.dueDate}
                    onChange={(e) => setCreateForm({ ...createForm, dueDate: e.target.value })}
                  />
                </div>
              </div>

              {/* OTP Verification Panel */}
              <div style={{ padding: '16px', backgroundColor: 'var(--bg-secondary)', borderRadius: '8px', border: `1px solid ${otpVerified ? 'var(--color-success)' : topOtpRequired ? 'var(--color-warning)' : 'var(--border-color)'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--brand-ocean)' }}>
                    🔒 Otorisasi Kredit — Verifikasi OTP Pelanggan
                  </div>
                  {otpVerified ? (
                    <span className="badge badge-success">✓ OTP Terverifikasi — Siap Terbitkan</span>
                  ) : topOtpRequired ? (
                    <span className="badge badge-warning">⚠️ OTP Wajib untuk Transaksi TOP</span>
                  ) : (
                    <span className="badge badge-neutral">🔓 OTP Dinonaktifkan (Dapat Langsung Diterbitkan)</span>
                  )}
                </div>

                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                  {selectedCustomerObj
                    ? `Pelanggan: ${selectedCustomerObj.name} • Email: ${selectedCustomerObj.email || '-'} • Plafon Kredit: ${fmtCurrency(selectedCustomerObj.creditLimit)} • Status TOP: ${selectedCustomerObj.allowTop ? '✓ Aktif' : '✗ Belum Aktif'}`
                    : '⚠️ Pilih pelanggan terlebih dahulu untuk dapat mengirim kode OTP.'}
                  {!topOtpRequired && ' (Otorisasi OTP untuk TOP dinonaktifkan di Pengaturan Sistem)'}
                </p>

                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleSendOtp}
                    disabled={!createForm.customerId || otpLoading || otpVerified}
                  >
                    {otpLoading && !otpSent ? 'Mengirim OTP...' : otpSent ? '🔁 Kirim Ulang OTP' : '📧 Kirim Kode OTP ke Pelanggan'}
                  </button>

                  {otpSent && (
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Masukkan 6-digit OTP"
                        value={createForm.otpCode}
                        onChange={(e) => setCreateForm({ ...createForm, otpCode: e.target.value })}
                        style={{ width: '160px', textAlign: 'center', letterSpacing: '3px', fontFamily: 'var(--font-mono)', fontWeight: 700 }}
                        maxLength={6}
                      />
                      <button
                        type="button"
                        className={`btn btn-sm ${otpVerified ? 'btn-secondary' : 'btn-primary'}`}
                        onClick={handleVerifyOtp}
                        disabled={otpLoading || otpVerified}
                      >
                        {otpVerified ? '✓ Terverifikasi' : 'Verifikasi OTP'}
                      </button>
                    </div>
                  )}
                </div>

                {otpPreview && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px', padding: '4px 8px', backgroundColor: 'rgba(0,0,0,0.04)', borderRadius: '4px' }}>
                    🧪 [Dev / Simulasi] Kode OTP: <strong style={{ color: 'var(--brand-ocean)', letterSpacing: '2px' }}>{otpPreview}</strong>
                  </div>
                )}
              </div>

              {/* Items Table */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div>
                    <label style={{ fontSize: '13px', fontWeight: 700 }}>
                      Rincian Barang Penjualan ({formLines.length} Item)
                    </label>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      Pilih produk menggunakan pencarian nama / SKU, tentukan kuantitas, harga, pajak, dan diskon.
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
                          quantity: 1,
                          unitPrice: 0,
                          taxRate: defaultSalesTax ? Number(defaultSalesTax.rate) : 11,
                          discountAmount: 0,
                        },
                      ])
                    }
                  >
                    ➕ Tambah Baris Barang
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
                                    subLabel: `${p.sku || '-'} • ${fmtCurrency(prodPrice)}${uom ? ` / ${uom}` : ''}`,
                                  };
                                })}
                                value={line.productId}
                                onChange={(prodId) => {
                                  const prod = products.find((p) => p.id === prodId);
                                  const prodPrice = Number((prod as any)?.baseSellingPrice ?? (prod as any)?.sellingPrice ?? (prod as any)?.price ?? (prod as any)?.sellPrice ?? 0);
                                  loadLotsForProduct(prodId);
                                  setFormLines((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            productId: prodId,
                                            lotId: '',
                                            unitPrice: prodPrice,
                                            taxRate: item.taxRate || (defaultSalesTax ? Number(defaultSalesTax.rate) : 11),
                                          }
                                        : item
                                    )
                                  );
                                }}
                                placeholder="-- Cari Nama / SKU Produk --"
                                searchPlaceholder="Cari nama produk, SKU..."
                                required
                              />
                              {line.productId && (productLotsMap[line.productId]?.length ?? 0) > 0 && (
                                <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', fontWeight: 600 }}>🏷️ Lot:</span>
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
                                    <option value="">⚡ Auto {productPolicyMap[line.productId] ?? 'FIFO'} (Otomatis)</option>
                                    {productLotsMap[line.productId]?.map((lot: any) => (
                                      <option key={lot.lotId} value={lot.lotId}>
                                        Lot: {lot.lotNumber} • Exp: {lot.expiryDate ? new Date(lot.expiryDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US') : '-'} • Sisa: {lot.qtyAvailable ?? lot.qtyOnHand ?? 0}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </td>


                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <input
                                  type="number"
                                  className="form-control form-control-sm"
                                  min="0"
                                  step="any"
                                  placeholder="1"
                                  value={line.quantity}
                                  onChange={(e) => {
                                    const val = e.target.value === '' ? '' : (parseFloat(e.target.value) || 0);
                                    setFormLines((prev) =>
                                      prev.map((item, i) => (i === idx ? { ...item, quantity: val } : item))
                                    );
                                  }}
                                  style={{ textAlign: 'center', flex: 1, fontWeight: 700 }}
                                  required
                                />
                                {(() => {
                                  const p = products.find((prod) => prod.id === line.productId);
                                  const uom = (p as any)?.baseUom?.code || (p as any)?.baseUom?.name || (p as any)?.uom?.code || (p as any)?.uom?.name || '';
                                  return uom ? <span style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', fontWeight: 600 }}>{uom}</span> : null;
                                })()}
                              </div>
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
                                <option value="0">Bebas Pajak (0%)</option>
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
                  const totals = calculateFormTotal();
                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px', marginTop: '10px' }}>
                      <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '8px 12px' }}>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>SUBTOTAL KOTOR</div>
                        <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: 'var(--font-mono)', marginTop: '2px' }}>{fmtCurrency(totals.grossSubtotal)}</div>
                      </div>
                      <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '8px 12px' }}>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>TOTAL DISKON</div>
                        <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--color-warning)', marginTop: '2px' }}>
                          {totals.totalDiscount > 0 ? `-${fmtCurrency(totals.totalDiscount)}` : 'Rp 0'}
                        </div>
                      </div>
                      <div style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '8px 12px' }}>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>TOTAL PAJAK (PPN)</div>
                        <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--brand-ocean)', marginTop: '2px' }}>
                          {totals.totalTax > 0 ? `+${fmtCurrency(totals.totalTax)}` : 'Rp 0'}
                        </div>
                      </div>
                      <div style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: '6px', padding: '8px 12px' }}>
                        <div style={{ fontSize: '10px', color: 'var(--color-success)', fontWeight: 700 }}>GRAND TOTAL FAKTUR</div>
                        <div style={{ fontSize: '15px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--color-success)', marginTop: '2px' }}>{fmtCurrency(totals.total)}</div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Notes */}
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Catatan / Keterangan Faktur (Opsional)</label>
                <textarea
                  className="form-control"
                  rows={2}
                  placeholder="Catatan pengiriman, referensi PO, atau keterangan tambahan..."
                  value={createForm.notes}
                  onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                  style={{ resize: 'vertical' }}
                />
              </div>

              {/* Uang Muka — Opsional untuk TOP */}
              <div style={{ padding: '16px', backgroundColor: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                <div style={{ fontWeight: 600, fontSize: '13px', marginBottom: '4px' }}>🏦 Uang Muka / DP (Opsional)</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                  Jika pelanggan membayar sebagian di muka, isi nominal di bawah. Sisanya akan menjadi piutang sesuai jatuh tempo TOP.
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Metode Pembayaran DP</label>
                    <select
                      className="form-control"
                      value={createForm.paymentMethodId}
                      onChange={(e) => setCreateForm({ ...createForm, paymentMethodId: e.target.value })}
                    >
                      <option value="">-- Tidak Ada Uang Muka --</option>
                      {paymentMethods.map((pm) => (
                        <option key={pm.id} value={pm.id}>{pm.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Nominal DP (Rp)</label>
                    <input
                      type="number"
                      className="form-control"
                      placeholder="0"
                      min={0}
                      value={createForm.paidAmount || ''}
                      onChange={(e) => setCreateForm({ ...createForm, paidAmount: Number(e.target.value) || 0 })}
                      style={{ textAlign: 'right' }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', justifyContent: 'center' }}>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Total Faktur: <strong style={{ fontSize: '15px', color: 'var(--text-main)' }}>{fmtCurrency(calculateFormTotal().total)}</strong>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--color-warning)' }}>
                      Sisa Piutang: <strong>{fmtCurrency(Math.max(0, calculateFormTotal().total - Number(createForm.paidAmount || 0)))}</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setCreateModalOpen(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={creating}>
                  {creating ? 'Menerbitkan Faktur...' : '💾 Terbitkan Faktur Penjualan'}
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}

export default function SalesInvoicesPage() {
  return (
    <Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-muted)' }}>Memuat Faktur Penjualan...</div>}>
      <SalesInvoicesContent />
    </Suspense>
  );
}
