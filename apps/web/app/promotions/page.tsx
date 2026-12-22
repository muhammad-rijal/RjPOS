'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useI18n } from '../../lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { VoucherManagementModal } from '@/components/promotions/VoucherManagementModal';
import { useToast } from '@/lib/toast-context';

interface Promotion {
  id: string;
  code: string;
  name: string;
  description?: string;
  voucherCode?: string;
  isVoucher?: boolean;
  voucherMode?: 'SINGLE_CODE' | 'UNIQUE_SERIALS';
  voucherImageUrl?: string | null;
  currentUsageCount?: number;
  type: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'BUY_X_GET_Y' | 'TIERED_DISCOUNT' | 'BUNDLE_PRICE';
  rewardType?: 'SAME_OR_CATEGORY' | 'SPECIFIC_PRODUCT';
  rewardProductId?: string;
  status: 'DRAFT' | 'ACTIVE' | 'INACTIVE' | 'EXPIRED';
  priority?: number;
  stackingMode?: 'EXCLUSIVE' | 'STACKABLE' | 'BEST_BENEFIT';
  stackGroup?: string;
  ignoreOtherPromo?: boolean;
  isMultiple?: boolean;
  applyTarget?: 'ORDER_HEADER' | 'LINE_ITEM' | 'SPECIFIC_PRODUCTS' | 'SPECIFIC_CATEGORIES';
  startDate?: string;
  endDate?: string;
  discountValue?: number;
  maxDiscountAmount?: number;
  minSpendAmount?: number;
  minQuantity?: number;
  buyQty?: number;
  getQty?: number;
  getDiscountPercent?: number;
  usageLimitGlobal?: number;
  usageCountGlobal?: number;
  usageLimitPerCustomer?: number;
  usageLimitPerDay?: number;
  usageLimitPerWeek?: number;
  usageLimitPerMonth?: number;
  usageLimitPerYear?: number;
  usageLimitPerCustomerPerDay?: number;
  isOutletExclusive?: boolean;
  isChannelExclusive?: boolean;
  isCustomerTierExclusive?: boolean;
  allowedCustomerTierIds?: string[];
  includedProductIds?: string[];
  excludedProductIds?: string[];
  includedCategoryIds?: string[];
  excludedCategoryIds?: string[];
  outletScopes?: { outletId: string; outlet?: { id: string; name: string } }[];
  channelScopes?: { salesChannelId: string; salesChannel?: { id: string; name: string } }[];
  restaurantOrderType?: 'ALL' | 'DINE_IN' | 'TAKE_AWAY';
  applicableForDelivery?: boolean;
  isDeliveryOnly?: boolean;
  deliveryChannelIds?: string[] | null;
  tiers?: any[];
}

export default function PromotionsPage() {
  const { t, locale } = useI18n();
  const isId = locale === 'id';
  const { showToast } = useToast();
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableSearch, setTableSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [promoTab, setPromoTab] = useState<'ALL' | 'PROMO' | 'VOUCHER'>('ALL');

  // Master options for conditions
  const [categories, setCategories] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [memberTiers, setMemberTiers] = useState<any[]>([]);
  const [salesChannels, setSalesChannels] = useState<any[]>([
    { id: 'pos_store', name: (locale === 'id' ? 'Kasir Toko (POS)' : 'Store Cashier (POS)') },
    { id: 'online_store', name: 'Toko Online / Web' },
    { id: 'marketplace', name: 'Marketplace Integration' },
    { id: 'b2b_sales', name: 'Sales B2B / Wholesale' },
  ]);

  // Voucher Management Modal State
  const [voucherManagementPromo, setVoucherManagementPromo] = useState<Promotion | null>(null);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPromo, setEditingPromo] = useState<Promotion | null>(null);
  const [activeModalTab, setActiveModalTab] = useState<'GENERAL' | 'SCOPE' | 'CHANNELS' | 'QUOTA' | 'TIERS'>('GENERAL');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Search filter states inside modal pickers
  const [catSearch, setCatSearch] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [excludedProdSearch, setExcludedProdSearch] = useState('');

  // Form State
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    description: '',
    isVoucher: false,
    voucherCode: '',
    voucherMode: 'SINGLE_CODE' as 'SINGLE_CODE' | 'UNIQUE_SERIALS',
    voucherImageUrl: '',
    type: 'PERCENTAGE' as Promotion['type'],
    rewardType: 'SAME_OR_CATEGORY' as 'SAME_OR_CATEGORY' | 'SPECIFIC_PRODUCT',
    rewardProductId: '',
    status: 'ACTIVE' as Promotion['status'],
    priority: 10,
    stackingMode: 'STACKABLE' as 'EXCLUSIVE' | 'STACKABLE' | 'BEST_BENEFIT',
    stackGroup: '',
    ignoreOtherPromo: false,
    isMultiple: true,
    applyTarget: 'LINE_ITEM' as 'ORDER_HEADER' | 'LINE_ITEM' | 'SPECIFIC_PRODUCTS' | 'SPECIFIC_CATEGORIES',
    discountValue: 10,
    maxDiscountAmount: 0,
    minSpendAmount: 0,
    minQuantity: 0,
    buyQty: 2,
    getQty: 1,
    getDiscountPercent: 100,
    startDate: '',
    endDate: '',
    scopeMode: 'ALL_CATALOG' as 'ALL_CATALOG' | 'SPECIFIC_CATEGORIES' | 'SPECIFIC_PRODUCTS',
    includedCategoryIds: [] as string[],
    excludedCategoryIds: [] as string[],
    includedProductIds: [] as string[],
    excludedProductIds: [] as string[],
    isOutletExclusive: false,
    outletIds: [] as string[],
    isChannelExclusive: false,
    salesChannelIds: [] as string[],
    restaurantOrderType: 'ALL' as 'ALL' | 'DINE_IN' | 'TAKE_AWAY',
    applicableForDelivery: false,
    isDeliveryOnly: false,
    deliveryChannelIds: [] as string[],
    isCustomerTierExclusive: false,
    allowedCustomerTierIds: [] as string[],
    usageLimitGlobal: 0,
    usageLimitPerCustomer: 0,
    usageLimitPerDay: 0,
    usageLimitPerWeek: 0,
    usageLimitPerMonth: 0,
    usageLimitPerYear: 0,
    usageLimitPerCustomerPerDay: 0,
    tiers: [] as { tierNumber: number; minThreshold: number; discountValue: number; tierType: 'QUANTITY' | 'AMOUNT' }[],
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [promoRes, catRes, prodRes, outletRes, tierRes, channelRes] = await Promise.all([
        api.get<Promotion[]>('/promotions').catch(() => []),
        api.get<any[]>('/catalog/categories?limit=500').catch(() => []),
        api.get<any[]>('/catalog/products?limit=500').catch(() => []),
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<any[]>('/contacts/member-levels').catch(() => []),
        api.get<any[]>('/company/order-types').catch(() => []),
      ]);

      setPromotions(Array.isArray(promoRes) ? promoRes : (promoRes as any)?.data || (promoRes as any)?.items || []);
      setCategories(Array.isArray(catRes) ? catRes : (catRes as any)?.data || (catRes as any)?.items || []);
      setProducts(Array.isArray(prodRes) ? prodRes : (prodRes as any)?.items || (prodRes as any)?.data || []);
      setOutlets(Array.isArray(outletRes) ? outletRes : (outletRes as any)?.data || (outletRes as any)?.items || []);
      setMemberTiers(Array.isArray(tierRes) ? tierRes : (tierRes as any)?.data || (tierRes as any)?.items || []);

      const dynamicChannels = Array.isArray(channelRes) ? channelRes : (channelRes as any)?.data || [];
      if (dynamicChannels.length > 0) {
        setSalesChannels(dynamicChannels);
      }
    } catch (e) {
      console.error('Failed to load promotions & master data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreateModal = () => {
    setEditingPromo(null);
    setFormData({
      code: `PROMO-${Date.now().toString().slice(-4)}`,
      name: '',
      description: '',
      isVoucher: false,
      voucherCode: '',
      voucherMode: 'SINGLE_CODE',
      voucherImageUrl: '',
      type: 'PERCENTAGE',
      rewardType: 'SAME_OR_CATEGORY',
      rewardProductId: '',
      status: 'ACTIVE',
      priority: 10,
      stackingMode: 'STACKABLE',
      stackGroup: '',
      ignoreOtherPromo: false,
      isMultiple: true,
      applyTarget: 'LINE_ITEM',
      discountValue: 10,
      maxDiscountAmount: 0,
      minSpendAmount: 0,
      minQuantity: 0,
      buyQty: 2,
      getQty: 1,
      getDiscountPercent: 100,
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      scopeMode: 'ALL_CATALOG',
      includedCategoryIds: [],
      excludedCategoryIds: [],
      includedProductIds: [],
      excludedProductIds: [],
      isOutletExclusive: false,
      outletIds: [],
      isChannelExclusive: false,
      salesChannelIds: [],
      restaurantOrderType: 'ALL',
      applicableForDelivery: false,
      isDeliveryOnly: false,
      deliveryChannelIds: [],
      isCustomerTierExclusive: false,
      allowedCustomerTierIds: [],
      usageLimitGlobal: 0,
      usageLimitPerCustomer: 0,
      usageLimitPerDay: 0,
      usageLimitPerWeek: 0,
      usageLimitPerMonth: 0,
      usageLimitPerYear: 0,
      usageLimitPerCustomerPerDay: 0,
      tiers: [
        { tierNumber: 1, minThreshold: 3, discountValue: 5, tierType: 'QUANTITY' },
        { tierNumber: 2, minThreshold: 6, discountValue: 10, tierType: 'QUANTITY' },
        { tierNumber: 3, minThreshold: 12, discountValue: 15, tierType: 'QUANTITY' },
      ],
    });
    setFormError(null);
    setCatSearch('');
    setProdSearch('');
    setExcludedProdSearch('');
    setActiveModalTab('GENERAL');
    setModalOpen(true);
  };

  const openEditModal = (p: Promotion) => {
    setEditingPromo(p);
    let determinedScope: 'ALL_CATALOG' | 'SPECIFIC_CATEGORIES' | 'SPECIFIC_PRODUCTS' = 'ALL_CATALOG';
    if (p.includedProductIds && p.includedProductIds.length > 0) {
      determinedScope = 'SPECIFIC_PRODUCTS';
    } else if (p.includedCategoryIds && p.includedCategoryIds.length > 0) {
      determinedScope = 'SPECIFIC_CATEGORIES';
    }

    setFormData({
      code: p.code,
      name: p.name,
      description: p.description || '',
      isVoucher: p.isVoucher || !!p.voucherCode,
      voucherCode: p.voucherCode || '',
      voucherMode: (p.voucherMode || (p.isVoucher ? 'SINGLE_CODE' : 'SINGLE_CODE')) as 'SINGLE_CODE' | 'UNIQUE_SERIALS',
      voucherImageUrl: p.voucherImageUrl || '',
      type: p.type,
      rewardType: p.rewardType || 'SAME_OR_CATEGORY',
      rewardProductId: p.rewardProductId || '',
      status: p.status,
      priority: p.priority ?? 10,
      stackingMode: p.stackingMode || 'STACKABLE',
      stackGroup: p.stackGroup || '',
      ignoreOtherPromo: !!p.ignoreOtherPromo,
      isMultiple: p.isMultiple !== false,
      applyTarget: p.applyTarget || 'LINE_ITEM',
      discountValue: p.discountValue ?? 0,
      maxDiscountAmount: p.maxDiscountAmount ?? 0,
      minSpendAmount: p.minSpendAmount ?? 0,
      minQuantity: p.minQuantity ?? 0,
      buyQty: p.buyQty ?? 2,
      getQty: p.getQty ?? 1,
      getDiscountPercent: p.getDiscountPercent ?? 100,
      startDate: p.startDate ? new Date(p.startDate).toISOString().slice(0, 10) : '',
      endDate: p.endDate ? new Date(p.endDate).toISOString().slice(0, 10) : '',
      scopeMode: determinedScope,
      includedCategoryIds: p.includedCategoryIds || [],
      excludedCategoryIds: p.excludedCategoryIds || [],
      includedProductIds: p.includedProductIds || [],
      excludedProductIds: p.excludedProductIds || [],
      isOutletExclusive: !!p.isOutletExclusive,
      outletIds: p.outletScopes ? p.outletScopes.map((o) => o.outletId) : [],
      isChannelExclusive: !!p.isChannelExclusive,
      salesChannelIds: p.channelScopes ? p.channelScopes.map((c) => c.salesChannelId) : [],
      restaurantOrderType: (p.restaurantOrderType as any) || 'ALL',
      applicableForDelivery: !!p.applicableForDelivery,
      isDeliveryOnly: !!p.isDeliveryOnly,
      deliveryChannelIds: Array.isArray(p.deliveryChannelIds) ? (p.deliveryChannelIds as string[]) : [],
      isCustomerTierExclusive: !!p.isCustomerTierExclusive,
      allowedCustomerTierIds: p.allowedCustomerTierIds || [],
      usageLimitGlobal: p.usageLimitGlobal ?? 0,
      usageLimitPerCustomer: p.usageLimitPerCustomer ?? 0,
      usageLimitPerDay: p.usageLimitPerDay ?? 0,
      usageLimitPerWeek: p.usageLimitPerWeek ?? 0,
      usageLimitPerMonth: p.usageLimitPerMonth ?? 0,
      usageLimitPerYear: p.usageLimitPerYear ?? 0,
      usageLimitPerCustomerPerDay: p.usageLimitPerCustomerPerDay ?? 0,
      tiers: p.tiers && p.tiers.length > 0 ? p.tiers : [
        { tierNumber: 1, minThreshold: 3, discountValue: 5, tierType: 'QUANTITY' },
      ],
    });
    setFormError(null);
    setCatSearch('');
    setProdSearch('');
    setExcludedProdSearch('');
    setActiveModalTab('GENERAL');
    setModalOpen(true);
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.code.trim()) {
      setFormError(isId ? 'Nama promosi dan kode unik wajib diisi.' : 'Promotion name and unique code are required.');
      return;
    }
    if (formData.isVoucher && formData.voucherMode === 'SINGLE_CODE' && !formData.voucherCode.trim()) {
      setFormError(isId ? 'Kode voucher bersama wajib diisi jika tipe adalah voucher dengan kode tetap.' : 'Coupon voucher code is required if type is single code voucher.');
      return;
    }

    if (formData.scopeMode === 'SPECIFIC_CATEGORIES' && formData.includedCategoryIds.length === 0) {
      setFormError(isId ? 'Silakan pilih minimal satu kategori produk.' : 'Please select at least one product category.');
      return;
    }

    if (formData.scopeMode === 'SPECIFIC_PRODUCTS' && formData.includedProductIds.length === 0) {
      setFormError(isId ? 'Silakan pilih minimal satu produk tertentu.' : 'Please select at least one specific product.');
      return;
    }

    if (formData.type === 'BUY_X_GET_Y' && formData.rewardType === 'SPECIFIC_PRODUCT' && !formData.rewardProductId) {
      setFormError(isId ? 'Silakan pilih produk hadiah gratis khusus (Freebie SKU).' : 'Please select a freebie gift product (Freebie SKU).');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const payload: any = {
        code: formData.code.trim().toUpperCase(),
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
        isVoucher: formData.isVoucher,
        voucherMode: formData.isVoucher ? formData.voucherMode : 'SINGLE_CODE',
        voucherCode: formData.isVoucher && formData.voucherMode === 'SINGLE_CODE' ? formData.voucherCode.trim().toUpperCase() : undefined,
        voucherImageUrl: formData.isVoucher && formData.voucherImageUrl ? formData.voucherImageUrl : undefined,
        type: formData.type,
        rewardType: formData.type === 'BUY_X_GET_Y' ? formData.rewardType : undefined,
        rewardProductId: formData.type === 'BUY_X_GET_Y' && formData.rewardType === 'SPECIFIC_PRODUCT' && formData.rewardProductId ? formData.rewardProductId : undefined,
        status: formData.status,
        priority: Number(formData.priority) || 10,
        stackingMode: formData.stackingMode,
        stackGroup: formData.stackGroup.trim() || undefined,
        ignoreOtherPromo: formData.ignoreOtherPromo,
        isMultiple: formData.isMultiple,
        applyTarget: formData.applyTarget,
        discountValue: Number(formData.discountValue) || 0,
        maxDiscountAmount: Number(formData.maxDiscountAmount) > 0 ? Number(formData.maxDiscountAmount) : undefined,
        minSpendAmount: Number(formData.minSpendAmount) > 0 ? Number(formData.minSpendAmount) : undefined,
        minQuantity: Number(formData.minQuantity) > 0 ? Number(formData.minQuantity) : undefined,
        buyQty: formData.type === 'BUY_X_GET_Y' ? Number(formData.buyQty) : undefined,
        getQty: formData.type === 'BUY_X_GET_Y' ? Number(formData.getQty) : undefined,
        getDiscountPercent: formData.type === 'BUY_X_GET_Y' ? Number(formData.getDiscountPercent) : undefined,
        startDate: formData.startDate ? new Date(formData.startDate).toISOString() : undefined,
        endDate: formData.endDate ? new Date(formData.endDate).toISOString() : undefined,
        // Scope definitions
        includedCategoryIds: formData.scopeMode === 'SPECIFIC_CATEGORIES' && formData.includedCategoryIds.length > 0 ? formData.includedCategoryIds : undefined,
        targetCategoryIds: formData.scopeMode === 'SPECIFIC_CATEGORIES' && formData.includedCategoryIds.length > 0 ? formData.includedCategoryIds : undefined,
        excludedCategoryIds: formData.scopeMode === 'ALL_CATALOG' && formData.excludedCategoryIds.length > 0 ? formData.excludedCategoryIds : undefined,
        includedProductIds: formData.scopeMode === 'SPECIFIC_PRODUCTS' && formData.includedProductIds.length > 0 ? formData.includedProductIds : undefined,
        excludedProductIds: formData.excludedProductIds.length > 0 ? formData.excludedProductIds : undefined,
        // Outlets & Channels & Member Tiers
        isOutletExclusive: formData.isOutletExclusive,
        outletIds: formData.isOutletExclusive ? formData.outletIds : [],
        isChannelExclusive: formData.isChannelExclusive,
        salesChannelIds: formData.isChannelExclusive ? formData.salesChannelIds : [],
        restaurantOrderType: formData.isChannelExclusive ? 'ALL' : (formData.restaurantOrderType || 'ALL'),
        applicableForDelivery: !formData.isChannelExclusive && formData.applicableForDelivery,
        isDeliveryOnly: false,
        deliveryChannelIds: !formData.isChannelExclusive && formData.applicableForDelivery && formData.deliveryChannelIds.length > 0 ? formData.deliveryChannelIds : undefined,
        isCustomerTierExclusive: formData.isCustomerTierExclusive,
        allowedCustomerTierIds: formData.isCustomerTierExclusive ? formData.allowedCustomerTierIds : undefined,
        // Periodic Quotas
        usageLimitGlobal: Number(formData.usageLimitGlobal) > 0 ? Number(formData.usageLimitGlobal) : undefined,
        usageLimitPerCustomer: Number(formData.usageLimitPerCustomer) > 0 ? Number(formData.usageLimitPerCustomer) : undefined,
        usageLimitPerDay: Number(formData.usageLimitPerDay) > 0 ? Number(formData.usageLimitPerDay) : undefined,
        usageLimitPerWeek: Number(formData.usageLimitPerWeek) > 0 ? Number(formData.usageLimitPerWeek) : undefined,
        usageLimitPerMonth: Number(formData.usageLimitPerMonth) > 0 ? Number(formData.usageLimitPerMonth) : undefined,
        usageLimitPerYear: Number(formData.usageLimitPerYear) > 0 ? Number(formData.usageLimitPerYear) : undefined,
        usageLimitPerCustomerPerDay: Number(formData.usageLimitPerCustomerPerDay) > 0 ? Number(formData.usageLimitPerCustomerPerDay) : undefined,
        tiers: formData.type === 'TIERED_DISCOUNT' ? formData.tiers : undefined,
      };

      if (editingPromo) {
        await api.put(`/promotions/${editingPromo.id}`, payload);
        showToast('success', (locale === 'id' ? 'Promosi berhasil diperbarui' : "Promotion updated successfully"));
      } else {
        await api.post('/promotions', payload);
        showToast('success', (locale === 'id' ? 'Promosi baru berhasil dibuat' : "New promotion created successfully"));
      }

      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFormError(err.message || 'Terjadi kesalahan saat menyimpan.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const [promoToDeactivate, setPromoToDeactivate] = useState<Promotion | null>(null);
  const [isDeactivatingPromo, setIsDeactivatingPromo] = useState(false);

  const handleDeletePromo = (p: Promotion) => {
    setPromoToDeactivate(p);
  };

  const confirmDeactivatePromo = async () => {
    if (!promoToDeactivate) return;
    setIsDeactivatingPromo(true);
    try {
      await api.delete(`/promotions/${promoToDeactivate.id}`);
      showToast('success', locale === 'id' ? `Promosi '${promoToDeactivate.name}' berhasil dinonaktifkan` : `Promotion '${promoToDeactivate.name}' deactivated successfully`);
      setPromoToDeactivate(null);
      await loadData();
    } catch (e: any) {
      showToast('error', e.message || (locale === 'id' ? 'Gagal menonaktifkan promosi' : 'Failed to deactivate promotion'));
    } finally {
      setIsDeactivatingPromo(false);
    }
  };

  const [promoToActivate, setPromoToActivate] = useState<Promotion | null>(null);
  const [isActivatingPromo, setIsActivatingPromo] = useState(false);

  const confirmActivatePromo = async () => {
    if (!promoToActivate) return;
    setIsActivatingPromo(true);
    try {
      await api.post(`/promotions/${promoToActivate.id}/activate`, {});
      showToast('success', locale === 'id' ? `Promosi '${promoToActivate.name}' berhasil diaktifkan kembali` : `Promotion '${promoToActivate.name}' reactivated successfully`);
      setPromoToActivate(null);
      await loadData();
    } catch (e: any) {
      showToast('error', e.message || (locale === 'id' ? 'Gagal mengaktifkan promosi' : 'Failed to reactivate promotion'));
    } finally {
      setIsActivatingPromo(false);
    }
  };

  const filteredPromotions = promotions.filter((p) => {
    if (promoTab === 'PROMO' && (p.isVoucher || !!p.voucherCode)) return false;
    if (promoTab === 'VOUCHER' && (!p.isVoucher && !p.voucherCode)) return false;
    if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
    if (typeFilter !== 'ALL' && p.type !== typeFilter) return false;
    if (!tableSearch.trim()) return true;
    const q = tableSearch.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      (p.voucherCode && p.voucherCode.toLowerCase().includes(q))
    );
  });

  const getPromoTypeBadge = (type: Promotion['type']) => {
    switch (type) {
      case 'PERCENTAGE':
        return <span className="badge badge-info">% Persentase</span>;
      case 'FIXED_AMOUNT':
        return <span className="badge badge-success">Rp Potongan Tetap</span>;
      case 'BUY_X_GET_Y':
        return <span className="badge badge-primary">Buy X Get Y</span>;
      case 'TIERED_DISCOUNT':
        return <span className="badge badge-sand">{isId ? 'Diskon Bertingkat' : 'Tiered Discount'}</span>;
      case 'BUNDLE_PRICE':
        return <span className="badge badge-warning">Paket Bundle</span>;
      default:
        return <span className="badge badge-neutral">{type}</span>;
    }
  };

  const getStatusBadge = (status: Promotion['status']) => {
    switch (status) {
      case 'ACTIVE':
        return <span className="badge badge-success">{locale === 'id' ? "✓ Aktif" : "✓ Active"}</span>;
      case 'DRAFT':
        return <span className="badge badge-neutral">Draft</span>;
      case 'INACTIVE':
        return <span className="badge badge-danger">{locale === 'id' ? "Nonaktif" : "Inactive"}</span>;
      case 'EXPIRED':
        return <span className="badge badge-warning">Kedaluwarsa</span>;
      default:
        return <span className="badge badge-neutral">{status}</span>;
    }
  };

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Helper to collect all category IDs including all nested descendants
  const getAllDescendantCategoryIds = (targetCatIds: string[], allCategories: any[]): Set<string> => {
    const result = new Set<string>(targetCatIds);
    let added = true;
    while (added) {
      added = false;
      for (const cat of allCategories) {
        if (cat.parentId && result.has(cat.parentId) && !result.has(cat.id)) {
          result.add(cat.id);
          added = true;
        }
      }
    }
    return result;
  };

  // Filtered categories & products for search in modal
  const filteredCategories = useMemo(() => {
    if (!catSearch.trim()) return categories;
    const q = catSearch.toLowerCase();
    return categories.filter((c) => (c.name || '').toLowerCase().includes(q));
  }, [categories, catSearch]);

  const filteredIncludedProducts = useMemo(() => {
    if (!prodSearch.trim()) return products;
    const q = prodSearch.toLowerCase();
    return products.filter((p) => (p.name || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q));
  }, [products, prodSearch]);

  const filteredExcludedProducts = useMemo(() => {
    let pool = products;
    if (formData.scopeMode === 'SPECIFIC_CATEGORIES') {
      if (formData.includedCategoryIds.length === 0) {
        return []; // If no category selected yet, pool is empty
      }
      const allowedCatIds = getAllDescendantCategoryIds(formData.includedCategoryIds, categories);
      pool = products.filter((p) => p.categoryId && allowedCatIds.has(p.categoryId));
    }
    if (!excludedProdSearch.trim()) return pool;
    const q = excludedProdSearch.toLowerCase();
    return pool.filter((p) => (p.name || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q));
  }, [products, categories, formData.scopeMode, formData.includedCategoryIds, excludedProdSearch]);

  const paginatedPromotions = filteredPromotions.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="container" style={{ paddingBottom: '40px' }}>
      {/* Header Banner */}
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            {t('promo.title')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '4px' }}>
            {t('promo.subtitle')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link href="/promotions/simulator" className="btn btn-secondary">
            {t('promo.simulatorBtn')}
          </Link>
          <button type="button" onClick={openCreateModal} className="btn btn-primary">
            + {t('promo.create')}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
        {[
          { key: 'ALL', label: `${isId ? 'Semua Promosi' : 'All Promotions'} (${promotions.length})` },
          { key: 'PROMO', label: `${isId ? 'Diskon Otomatis' : 'Automatic Discounts'} (${promotions.filter((p) => !p.isVoucher && !p.voucherCode).length})` },
          { key: 'VOUCHER', label: `${isId ? 'Voucher & Kupon' : 'Vouchers & Coupons'} (${promotions.filter((p) => p.isVoucher || !!p.voucherCode).length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`btn btn-sm ${promoTab === tab.key ? 'btn-primary' : 'btn-ghost'}`}
            style={{ border: promoTab === tab.key ? 'none' : '1px solid var(--border-color)' }}
            onClick={() => setPromoTab(tab.key as any)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filter & Search Bar */}
      <div className="card" style={{ padding: '16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', flex: '1 1 500px' }}>
            <div style={{ flex: '1 1 240px' }}>
              <input
                type="text"
                className="form-input"
                placeholder={isId ? 'Cari nama promo, kode kupon...' : 'Search promo name, coupon code...'}
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                style={{ height: '36px' }}
              />
            </div>
            <select
              className="form-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ width: '150px', height: '36px' }}
            >
              <option value="ALL">{locale === 'id' ? "Semua Status" : "All Statuses"}</option>
              <option value="ACTIVE">{locale === 'id' ? "Aktif" : "Active"}</option>
              <option value="DRAFT">Draft</option>
              <option value="INACTIVE">{locale === 'id' ? "Nonaktif" : "Inactive"}</option>
              <option value="EXPIRED">Kedaluwarsa</option>
            </select>
            <select
              className="form-select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              style={{ width: '180px', height: '36px' }}
            >
              <option value="ALL">{locale === 'id' ? "Semua Tipe Promo" : "All Promo Types"}</option>
              <option value="PERCENTAGE">{isId ? 'Diskon Persen (%)' : 'Percentage Discount (%)'}</option>
              <option value="FIXED_AMOUNT">Potongan Tetap (Rp)</option>
              <option value="BUY_X_GET_Y">Buy X Get Y</option>
              <option value="TIERED_DISCOUNT">{isId ? 'Diskon Bertingkat' : 'Tiered Discount'}</option>
              <option value="BUNDLE_PRICE">Paket Bundle</option>
            </select>
          </div>
          <button type="button" onClick={loadData} className="btn btn-secondary btn-sm" style={{ height: '36px' }}>
            Refresh
          </button>
        </div>
      </div>

      {/* Promotions List Table */}
      <div className="card">
        <div className="table-responsive" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ minWidth: '980px', fontSize: '13px' }}>
            <thead>
              <tr>
                <th>{locale === 'id' ? 'Nama Promosi & Kode' : 'Promo Name & Code'}</th>
                <th>{locale === 'id' ? 'Tipe Promosi' : 'Promotion Type'}</th>
                <th>{locale === 'id' ? 'Nilai Manfaat' : 'Benefit Value'}</th>
                <th>{locale === 'id' ? 'Cakupan Produk' : 'Product Scope'}</th>
                <th>{locale === 'id' ? 'Penggunaan / Kuota' : 'Usage / Quota'}</th>
                <th>{locale === 'id' ? 'Masa Berlaku' : 'Validity Period'}</th>
                <th>{locale === 'id' ? 'Status' : 'Status'}</th>
                <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Memuat data promosi & voucher..." : "Loading promotions & vouchers..."}
                  </td>
                </tr>
              ) : filteredPromotions.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Tidak ada promosi yang cocok dengan pencarian atau filter." : "No promotions match the search or filter."}
                  </td>
                </tr>
              ) : (
                paginatedPromotions.map((p) => {
                  const startDateStr = p.startDate ? new Date(p.startDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US') : 'Sekarang';
                  const endDateStr = p.endDate ? new Date(p.endDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US') : 'Selamanya';

                  let benefitDisplay = '-';
                  if (p.type === 'PERCENTAGE') {
                    benefitDisplay = `${p.discountValue}% Diskon ${p.maxDiscountAmount ? `(Maks Rp ${p.maxDiscountAmount.toLocaleString('id-ID')})` : ''}`;
                  } else if (p.type === 'FIXED_AMOUNT') {
                    benefitDisplay = `Rp ${(p.discountValue || 0).toLocaleString('id-ID')}`;
                  } else if (p.type === 'BUY_X_GET_Y') {
                    benefitDisplay = `Beli ${p.buyQty} Gratis ${p.getQty} (${p.getDiscountPercent}%)`;
                  } else if (p.type === 'TIERED_DISCOUNT') {
                    benefitDisplay = `${(p.tiers || []).length} Tingkatan Qty`;
                  } else if (p.type === 'BUNDLE_PRICE') {
                    benefitDisplay = `Paket Rp ${(p.discountValue || 0).toLocaleString('id-ID')}`;
                  }

                  let scopeBadge = <span className="badge badge-neutral">{locale === 'id' ? "Semua Produk" : "All Products"}</span>;
                  if (p.includedProductIds && p.includedProductIds.length > 0) {
                    scopeBadge = <span className="badge badge-primary">{p.includedProductIds.length} Produk Tertentu</span>;
                  } else if (p.includedCategoryIds && p.includedCategoryIds.length > 0) {
                    scopeBadge = <span className="badge badge-sand">{p.includedCategoryIds.length} Kategori (+ Turunan)</span>;
                  }

                  const hasGlobalLimit = p.usageLimitGlobal && p.usageLimitGlobal > 0;
                  const hasCustLimit = p.usageLimitPerCustomer && p.usageLimitPerCustomer > 0;
                  const hasDayLimit = p.usageLimitPerDay && p.usageLimitPerDay > 0;

                  return (
                    <tr key={p.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{p.name}</div>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', marginTop: '2px' }}>
                          <span className="badge badge-sand" style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                            {p.code}
                          </span>
                          {p.isVoucher ? (
                            <button
                              type="button"
                              onClick={() => setVoucherManagementPromo(p)}
                              className="badge badge-primary"
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '11px',
                                border: 'none',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title={
                                isId
                                  ? (p.voucherMode === 'UNIQUE_SERIALS'
                                      ? (locale === 'id' ? 'Klik untuk Kelola Nomor Seri Voucher & Cetak' : 'Click to Manage Voucher Serial Numbers & Print')
                                      : (locale === 'id' ? 'Klik untuk Desain Template Kartu & Cetak' : 'Click to Design Card Template & Print'))
                                  : (p.voucherMode === 'UNIQUE_SERIALS'
                                      ? 'Click to Manage Voucher Serials & Print'
                                      : 'Click to Design Card Template & Print')
                              }
                            >
                              {p.voucherMode === 'UNIQUE_SERIALS' ? (isId ? 'Nomor Seri Unik' : 'Unique Serials') : p.voucherCode || 'Voucher'}
                            </button>
                          ) : p.voucherCode ? (
                            <span className="badge badge-primary" style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                              {p.voucherCode}
                            </span>
                          ) : null}
                          {p.isDeliveryOnly ? (
                            <span className="badge badge-warning" style={{ fontSize: '10px' }}>
                              Khusus Delivery
                            </span>
                          ) : p.applicableForDelivery ? (
                            <span className="badge badge-info" style={{ fontSize: '10px' }}>
                              Delivery OK
                            </span>
                          ) : null}
                          {p.restaurantOrderType === 'DINE_IN' && (
                            <span className="badge badge-neutral" style={{ fontSize: '10px', color: 'var(--brand-ocean)' }}>
                              Resto Dine-In
                            </span>
                          )}
                          {p.restaurantOrderType === 'TAKE_AWAY' && (
                            <span className="badge badge-neutral" style={{ fontSize: '10px', color: 'var(--color-warning-text)' }}>
                              Resto Take-Away
                            </span>
                          )}
                          {p.priority && p.priority > 10 && (
                            <span className="badge badge-neutral" style={{ fontSize: '10px' }}>
                              Prio: {p.priority}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>{getPromoTypeBadge(p.type)}</td>
                      <td>
                        <strong style={{ color: 'var(--brand-ocean)' }}>{benefitDisplay}</strong>
                        {(p.minSpendAmount || 0) > 0 && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            Min. Rp {(p.minSpendAmount || 0).toLocaleString('id-ID')}
                          </div>
                        )}
                      </td>
                      <td>
                        {scopeBadge}
                        {p.excludedProductIds && p.excludedProductIds.length > 0 && (
                          <div style={{ fontSize: '10px', color: 'var(--danger)', marginTop: '2px' }}>
                            (-{p.excludedProductIds.length} produk dikecualikan)
                          </div>
                        )}
                      </td>
                      <td>
                        <div>
                          <strong>{p.usageCountGlobal || 0}</strong> /{' '}
                          <span style={{ color: hasGlobalLimit ? 'inherit' : 'var(--success)', fontWeight: 700 }}>
                            {hasGlobalLimit ? p.usageLimitGlobal : '∞ (Tak Terbatas)'}
                          </span>
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {hasCustLimit ? (
                            <span>Maks {p.usageLimitPerCustomer}x/user</span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>Bebas/user</span>
                          )}
                          {hasDayLimit && <span> • {p.usageLimitPerDay}x/hari</span>}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: '12px' }}>{startDateStr} - {endDateStr}</div>
                      </td>
                      <td>{getStatusBadge(p.status)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <ActionMenu
                          actions={[
                            ...(p.isVoucher
                              ? [
                                  {
                                    label:
                                      p.voucherMode === 'UNIQUE_SERIALS'
                                        ? (isId ? 'Kelola Nomor Seri & Cetak' : 'Manage Serials & Print')
                                        : (isId ? 'Desain Template & Cetak' : 'Template Design & Print'),
                                    icon: (
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="2" y="6" width="20" height="12" rx="2" />
                                        <circle cx="12" cy="12" r="2" />
                                        <path d="M6 12h.01M18 12h.01" />
                                      </svg>
                                    ),
                                    onClick: () => setVoucherManagementPromo(p),
                                  },
                                ]
                              : []),
                            {
                              label: (locale === 'id' ? 'Ubah Promosi' : 'Edit Promotion'),
                              icon: (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                </svg>
                              ),
                              onClick: () => openEditModal(p),
                            },
                            {
                              label: isId ? 'Aktifkan Kembali' : 'Reactivate',
                              variant: 'success',
                              hidden: p.status === 'ACTIVE',
                              icon: (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                              ),
                              onClick: () => setPromoToActivate(p),
                            },
                            {
                              label: isId ? 'Nonaktifkan' : 'Deactivate',
                              variant: 'danger',
                              hidden: p.status === 'INACTIVE',
                              icon: (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <polyline points="3 6 5 6 21 6" />
                                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                </svg>
                              ),
                              onClick: () => handleDeletePromo(p),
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
      </div>

      {/* Standard Pagination */}
      <Pagination
        currentPage={currentPage}
        totalItems={filteredPromotions.length}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
        itemLabel={locale === 'id' ? 'promosi' : 'promotions'}
      />

      {/* Visual Builder Modal */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card modal-card-xl" style={{ maxHeight: 'calc(100vh - 40px)', overflowY: 'auto' }}>
          <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>
                {editingPromo ? (locale === 'id' ? `Ubah Promosi: ${editingPromo.name}` : `Edit Promotion: ${editingPromo.name}`) : (locale === 'id' ? "Buat Promosi Baru (Visual Builder)" : "New Promotion (Visual Builder)")}
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                {locale === 'id' ? "Konfigurasi aturan pohon domain, spesifik kategori/produk, pengecualian produk, pembatasan outlet/channel/tier member, dan kuota pemakaian." : "Configure domain tree rules, specific categories/products, product exclusions, outlet/channel/member tier restrictions, and usage quotas."}
              </p>
            </div>
            <button type="button" onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          {formError && (
            <div className="alert alert-danger" style={{ marginBottom: '16px' }}>
              {formError}
            </div>
          )}

          {/* Modal Tab Navigation */}
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border-subtle)', marginBottom: '16px', gap: '4px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${activeModalTab === 'GENERAL' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setActiveModalTab('GENERAL')}
            >
              {locale === 'id' ? "1. Parameter Umum & Diskon" : "1. General Parameters & Discount"}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeModalTab === 'SCOPE' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setActiveModalTab('SCOPE')}
            >
              {locale === 'id' ? "2. Cakupan Produk & Kategori" : "2. Product & Category Scope"}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeModalTab === 'CHANNELS' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setActiveModalTab('CHANNELS')}
            >
              3. Saluran, Outlet & Member
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeModalTab === 'QUOTA' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setActiveModalTab('QUOTA')}
            >
              4. Periode & Kuota Limit
            </button>
            {formData.type === 'TIERED_DISCOUNT' && (
              <button
                type="button"
                className={`btn btn-sm ${activeModalTab === 'TIERS' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setActiveModalTab('TIERS')}
              >
                {locale === 'id' ? "5. Tingkatan Tier Diskon" : "5. Discount Tier Levels"}
              </button>
            )}
          </div>

          <form onSubmit={handleSavePromo}>
            {/* TAB 1: GENERAL & BENEFIT */}
            {activeModalTab === 'GENERAL' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="grid-2" style={{ gap: '16px' }}>
                  <div className="form-group">
                    <label className="form-label">{locale === 'id' ? "Nama Promosi *" : "Promotion Name *"}</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder={isId ? 'Contoh: Diskon Kategori Makanan 20%' : 'e.g.: 20% Off Food Category'}
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">{locale === 'id' ? "Kode Unik Internal *" : "Internal Unique Code *"}</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder={locale === 'id' ? "Contoh: PROMO-FOOD-20" : "Example: PROMO-FOOD-20"}
                      value={formData.code}
                      onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                      required
                    />
                  </div>
                </div>

                <div className="grid-3" style={{ gap: '16px' }}>
                  <div className="form-group">
                    <label className="form-label">{isId ? 'Tipe Promosi / Diskon *' : 'Promotion / Discount Type *'}</label>
                    <select
                      className="form-select"
                      value={formData.type}
                      onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                    >
                      <option value="PERCENTAGE">{isId ? 'Diskon Persentase (%)' : 'Percentage Discount (%)'}</option>
                      <option value="FIXED_AMOUNT">Potongan Nominal Tetap (Rp)</option>
                      <option value="BUY_X_GET_Y">Beli X Gratis Y (BXGY)</option>
                      <option value="TIERED_DISCOUNT">{isId ? 'Diskon Bertingkat Kuantitas (Tiered)' : 'Tiered Volume Discount'}</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">{isId ? 'Target Aplikasi Diskon' : 'Discount Application Target'}</label>
                    <select
                      className="form-select"
                      value={formData.applyTarget}
                      onChange={(e) => setFormData({ ...formData, applyTarget: e.target.value as any })}
                    >
                      <option value="LINE_ITEM">{locale === 'id' ? "Per Baris Produk yang Memenuhi Syarat (Line Item)" : "Per Eligible Product Line (Line Item)"}</option>
                      <option value="ORDER_HEADER">{locale === 'id' ? "Total Subtotal Pesanan (Order Header)" : "Order Subtotal (Order Header)"}</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">{locale === 'id' ? "Status Promosi" : "Promotion Status"}</label>
                    <select
                      className="form-select"
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    >
                      <option value="ACTIVE">{locale === 'id' ? "Aktif (Dapat digunakan)" : "Active (Usable)"}</option>
                      <option value="DRAFT">Draft (Disimpan saja)</option>
                      <option value="INACTIVE">{locale === 'id' ? "Nonaktif" : "Inactive"}</option>
                    </select>
                  </div>
                </div>

                {/* Voucher Toggle + applyTarget */}
                <div style={{ background: 'var(--bg-canvas)', padding: '12px 16px', borderRadius: 'var(--radius-md)', border: `1px solid ${formData.isVoucher ? 'rgba(56,189,248,0.4)' : 'var(--border-subtle)'}` }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={formData.isVoucher}
                      onChange={(e) => setFormData({
                        ...formData,
                        isVoucher: e.target.checked,
                        // Voucher selalu ORDER_HEADER; promo non-voucher default ke LINE_ITEM
                        applyTarget: e.target.checked ? 'ORDER_HEADER' : 'LINE_ITEM',
                      })}
                    />
                    <div>
                      <span>{locale === 'id' ? "Ini adalah Voucher (Kasir / Pembeli wajib input kode di POS)" : "This is a Voucher (Cashier / Buyer must enter the code at POS)"}</span>
                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0', fontWeight: 400 }}>
                        {locale === 'id' ? "Voucher hanya berlaku 1x per transaksi dan dipotong dari total belanja, bukan per item." : "Voucher applies once per transaction and is deducted from the order total, not per item."}
                      </p>
                    </div>
                  </label>

                  {formData.isVoucher && (
                    <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
                      <label className="form-label" style={{ fontWeight: 700, marginBottom: '6px' }}>{locale === 'id' ? "Mode Kode Voucher" : "Voucher Code Mode"}</label>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '8px',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: `1px solid ${formData.voucherMode === 'UNIQUE_SERIALS' ? 'var(--brand-ocean, #2563eb)' : 'var(--border-subtle)'}`,
                            backgroundColor: formData.voucherMode === 'UNIQUE_SERIALS' ? 'rgba(37, 99, 235, 0.05)' : 'transparent',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="radio"
                            name="voucherMode"
                            checked={formData.voucherMode === 'UNIQUE_SERIALS'}
                            onChange={() => setFormData({ ...formData, voucherMode: 'UNIQUE_SERIALS' })}
                            style={{ marginTop: '3px' }}
                          />
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-main)' }}>
                              {isId ? 'Nomor Seri Unik (Single-Use)' : 'Unique Serial Numbers (Single-Use)'}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              {isId
                                ? 'Setiap nomor voucher unik di-generate otomatis dan hanya berlaku 1 kali pakai. Master promosi tetap 1 baris.'
                                : 'Each voucher code is generated uniquely and valid for single use only. Promotion rule stays as 1 master row.'}
                            </div>
                          </div>
                        </label>

                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '8px',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: `1px solid ${formData.voucherMode === 'SINGLE_CODE' ? 'var(--brand-ocean, #2563eb)' : 'var(--border-subtle)'}`,
                            backgroundColor: formData.voucherMode === 'SINGLE_CODE' ? 'rgba(37, 99, 235, 0.05)' : 'transparent',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="radio"
                            name="voucherMode"
                            checked={formData.voucherMode === 'SINGLE_CODE'}
                            onChange={() => setFormData({ ...formData, voucherMode: 'SINGLE_CODE' })}
                            style={{ marginTop: '3px' }}
                          />
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-main)' }}>
                              {isId ? 'Satu Kode Promo Bersama' : 'Shared Coupon Code'}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              {isId
                                ? 'Semua pelanggan memakai kode yang sama (contoh: DISKONHEMAT) sesuai batas kuota.'
                                : 'All customers redeem the same promo code (e.g. SAVER20) up to the quota limit.'}
                            </div>
                          </div>
                        </label>
                      </div>

                      {formData.voucherMode === 'SINGLE_CODE' ? (
                        <div>
                          <label className="form-label">{isId ? 'Kode Voucher Bersama *' : 'Shared Coupon Code *'}</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder={isId ? 'Contoh: FOODSAVER20 / RJVIP2026' : 'e.g. FOODSAVER20 / RJVIP2026'}
                            value={formData.voucherCode}
                            onChange={(e) => setFormData({ ...formData, voucherCode: e.target.value.toUpperCase() })}
                            style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, width: '280px' }}
                            required={formData.voucherMode === 'SINGLE_CODE'}
                          />
                        </div>
                      ) : (
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          💡{' '}
                          <em>
                            {isId
                              ? 'Nomor seri unik dapat di-generate otomatis (1 - 500 nomor per klik) dan dicetak melalui tombol Kelola Nomor Seri & Cetak pada daftar promosi.'
                              : 'Unique serial numbers can be generated automatically (1 - 500 codes per click) and printed via Manage Serials & Print button in promotions list.'}
                          </em>
                        </div>
                      )}
                    </div>
                  )}

                  {/* applyTarget — hanya muncul jika BUKAN voucher dan BUKAN BUY_X_GET_Y */}
                  {!formData.isVoucher && formData.type !== 'BUY_X_GET_Y' && (
                    <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid var(--border-subtle)' }}>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '12px', marginBottom: '8px' }}>Tempat Potongan Diterapkan</label>
                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: formData.applyTarget === 'LINE_ITEM' ? 700 : 400 }}>
                          <input
                            type="radio"
                            name="applyTarget"
                            value="LINE_ITEM"
                            checked={formData.applyTarget === 'LINE_ITEM'}
                            onChange={() => setFormData({ ...formData, applyTarget: 'LINE_ITEM' })}
                          />
                          <div>
                            <span>Per Item (Line Item)</span>
                            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '1px 0 0', fontWeight: 400 }}>{locale === 'id' ? "Potongan diterapkan di setiap baris produk yang memenuhi syarat. Berlaku dalam persaingan anti-double-dipping per item." : "The deduction applies to every eligible product line. Subject to per-item anti-double-dipping competition."}</p>
                          </div>
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: formData.applyTarget === 'ORDER_HEADER' ? 700 : 400 }}>
                          <input
                            type="radio"
                            name="applyTarget"
                            value="ORDER_HEADER"
                            checked={formData.applyTarget === 'ORDER_HEADER'}
                            onChange={() => setFormData({ ...formData, applyTarget: 'ORDER_HEADER' })}
                          />
                          <div>
                            <span>{locale === 'id' ? "Total Belanja (Order Header)" : "Order Total (Order Header)"}</span>
                            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '1px 0 0', fontWeight: 400 }}>{locale === 'id' ? "Potongan sekali dari subtotal transaksi. Biasanya untuk promo toko / event tanpa kode." : "One-time deduction from the transaction subtotal. Usually for store promos / events without a code."}</p>
                          </div>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Info: BUY_X_GET_Y selalu LINE_ITEM */}
                  {!formData.isVoucher && formData.type === 'BUY_X_GET_Y' && (
                    <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '8px' }}>
                      {locale === 'id' ? "Promo Beli X Gratis Y selalu diterapkan per item secara otomatis." : "Buy X Get Y promos are always applied per item automatically."}
                    </p>
                  )}
                </div>

                {/* Specific Discount Parameters based on Type */}
                <div className="grid-3" style={{ gap: '16px' }}>
                  {formData.type === 'PERCENTAGE' && (
                    <>
                      <div className="form-group">
                        <label className="form-label">{isId ? 'Persentase Diskon (%) *' : 'Discount Percentage (%) *'}</label>
                        <input
                          type="number"
                          min="1"
                          max="100"
                          className="form-input"
                          value={formData.discountValue}
                          onChange={(e) => setFormData({ ...formData, discountValue: parseFloat(e.target.value) || 0 })}
                          required
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Maksimal Potongan (Rp 0 = Bebas)</label>
                        <input
                          type="number"
                          min="0"
                          className="form-input"
                          value={formData.maxDiscountAmount}
                          onChange={(e) => setFormData({ ...formData, maxDiscountAmount: parseFloat(e.target.value) || 0 })}
                        />
                      </div>
                    </>
                  )}

                  {formData.type === 'FIXED_AMOUNT' && (
                    <div className="form-group">
                      <label className="form-label">Nominal Potongan (Rp) *</label>
                      <input
                        type="number"
                        min="1"
                        className="form-input"
                        value={formData.discountValue}
                        onChange={(e) => setFormData({ ...formData, discountValue: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                  )}

                  {/* Toggle Berlaku Kelipatan (isMultiple) */}
                  {(formData.type === 'FIXED_AMOUNT' || formData.type === 'BUY_X_GET_Y') && (
                    <div style={{ gridColumn: '1 / -1', background: 'var(--bg-canvas)', padding: '10px 14px', borderRadius: 'var(--radius-md)', border: `1px solid ${formData.isMultiple ? 'var(--brand-ocean)' : 'var(--border-subtle)'}` }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={formData.isMultiple}
                          onChange={(e) => setFormData({ ...formData, isMultiple: e.target.checked })}
                        />
                        <div>
                          <span>Promo Berlaku Kelipatan (Multiples)</span>
                          <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0', fontWeight: 400 }}>
                            {formData.type === 'FIXED_AMOUNT'
                              ? 'Jika DICENTANG, potongan nominal dikalikan jumlah Qty (misal 3 pcs = 3x potongan Rp ' + (formData.discountValue || 0).toLocaleString('id-ID') + '). Jika TIDAK DICENTANG, potongan hanya 1x per transaksi.'
                              : 'Jika DICENTANG, promo Beli X Gratis Y berlaku kelipatan (misal Beli 4 Gratis 2, Beli 6 Gratis 3). Jika TIDAK DICENTANG, maksimal hadiah hanya 1x per transaksi.'}
                          </p>
                        </div>
                      </label>
                    </div>
                  )}

                  {formData.type === 'BUY_X_GET_Y' && (
                    <div style={{ gridColumn: '1 / -1', background: 'var(--bg-canvas)', padding: '12px 16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <label className="form-label" style={{ fontWeight: 700, margin: 0, color: 'var(--brand-ocean)' }}>
                        {locale === 'id' ? "Konfigurasi Mekanisme Hadiah Beli X Gratis/Diskon Y" : "Buy X Get Free/Discounted Y Reward Mechanism"}
                      </label>

                      {/* Reward Mode Selection */}
                      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer', fontWeight: formData.rewardType === 'SAME_OR_CATEGORY' ? 700 : 400 }}>
                          <input
                            type="radio"
                            name="rewardType"
                            value="SAME_OR_CATEGORY"
                            checked={formData.rewardType === 'SAME_OR_CATEGORY'}
                            onChange={() => setFormData({ ...formData, rewardType: 'SAME_OR_CATEGORY' })}
                          />
                          <span>{isId ? 'Mode A: Item Sama / Kategori Sama (Diskon item termurah di keranjang)' : 'Mode A: Same Item / Category (Discount cheapest item in cart)'}</span>
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer', fontWeight: formData.rewardType === 'SPECIFIC_PRODUCT' ? 700 : 400 }}>
                          <input
                            type="radio"
                            name="rewardType"
                            value="SPECIFIC_PRODUCT"
                            checked={formData.rewardType === 'SPECIFIC_PRODUCT'}
                            onChange={() => setFormData({ ...formData, rewardType: 'SPECIFIC_PRODUCT' })}
                          />
                          <span>{locale === 'id' ? "Mode B: Produk Hadiah Khusus (Freebie Gift SKU)" : "Mode B: Special Gift Product (Freebie Gift SKU)"}</span>
                        </label>
                      </div>

                      {/* Reward Product Picker if SPECIFIC_PRODUCT */}
                      {formData.rewardType === 'SPECIFIC_PRODUCT' && (
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">{isId ? 'Pilih Produk Hadiah / Freebie SKU *' : 'Select Gift Product / Freebie SKU *'}</label>
                          <select
                            className="form-select"
                            value={formData.rewardProductId}
                            onChange={(e) => setFormData({ ...formData, rewardProductId: e.target.value })}
                            required={formData.rewardType === 'SPECIFIC_PRODUCT'}
                          >
                            <option value="">{isId ? '-- Pilih Produk Hadiah --' : '-- Select Gift Product --'}</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.sku || p.code}) - Rp {(p.baseSellingPrice || 0).toLocaleString('id-ID')}
                              </option>
                            ))}
                          </select>
                          <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                            Pelanggan yang membeli minimal {formData.buyQty} pcs produk trigger di Tab 2 akan mendapatkan {formData.getQty} pcs produk hadiah ini gratis/diskon.
                          </p>
                        </div>
                      )}

                      <div className="grid-3" style={{ gap: '12px', marginTop: '4px' }}>
                        <div className="form-group">
                          <label className="form-label">{locale === 'id' ? "Jumlah Beli Produk Utama (X) *" : "Main Product Buy Quantity (X) *"}</label>
                          <input
                            type="number"
                            min="1"
                            className="form-input"
                            value={formData.buyQty}
                            onChange={(e) => setFormData({ ...formData, buyQty: parseInt(e.target.value) || 1 })}
                            required
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">{locale === 'id' ? "Jumlah Produk Hadiah (Y) *" : "Gift Product Quantity (Y) *"}</label>
                          <input
                            type="number"
                            min="1"
                            className="form-input"
                            value={formData.getQty}
                            onChange={(e) => setFormData({ ...formData, getQty: parseInt(e.target.value) || 1 })}
                            required
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">{isId ? 'Diskon Barang Hadiah (%)' : 'Gift Item Discount (%)'}</label>
                          <input
                            type="number"
                            min="1"
                            max="100"
                            className="form-input"
                            value={formData.getDiscountPercent}
                            onChange={(e) => setFormData({ ...formData, getDiscountPercent: parseInt(e.target.value) || 100 })}
                          />
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>100% = Gratis (Free)</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="form-group">
                    <label className="form-label">{locale === 'id' ? "Minimal Belanja Total (Rp 0 = Tanpa Min.)" : "Minimum Order Total (Rp 0 = No Min.)"}</label>
                    <input
                      type="number"
                      min="0"
                      className="form-input"
                      value={formData.minSpendAmount}
                      onChange={(e) => setFormData({ ...formData, minSpendAmount: parseFloat(e.target.value) || 0 })}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Minimal Total Item (Qty)</label>
                    <input
                      type="number"
                      min="0"
                      className="form-input"
                      value={formData.minQuantity}
                      onChange={(e) => setFormData({ ...formData, minQuantity: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                </div>

                <div style={{ background: 'var(--bg-canvas)', padding: '12px 16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      style={{ marginTop: '3px' }}
                      checked={formData.stackingMode === 'STACKABLE'}
                      onChange={(e) => setFormData({ ...formData, stackingMode: e.target.checked ? 'STACKABLE' : 'EXCLUSIVE' })}
                    />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-main)' }}>
                        {locale === 'id' ? "Bisa Ditumpuk / Digabung dengan Promo Lain (Stackable)" : "Stackable with Other Promos"}
                      </div>
                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                        {locale === 'id' ? "Jika dicentang, promo ini berjalan bersamaan dengan promo/voucher lain di cart yang sama." : "If checked, this promo runs alongside other promos/vouchers in the same cart."}
                        {locale === 'id' ? 'Jika ' : 'If '}<strong>{locale === 'id' ? "tidak dicentang (Eksklusif)" : "not checked (Exclusive)"}</strong>{locale === 'id' ? ', sistem hanya memilih 1 promo terbaik di antara semua promo non-stackable — promo dengan potongan lebih kecil otomatis gugur.' : ', the system picks only the single best promo among all non-stackable promos — promos with smaller deductions drop out automatically.'}
                      </p>
                    </div>
                  </label>
                </div>

                <div style={{ background: 'var(--bg-canvas)', padding: '10px 14px', borderRadius: 'var(--radius-md)', border: `1px solid ${formData.ignoreOtherPromo ? 'rgba(239,68,68,0.4)' : 'var(--border-subtle)'}` }}>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      style={{ marginTop: '3px' }}
                      checked={formData.ignoreOtherPromo}
                      onChange={(e) => setFormData({ ...formData, ignoreOtherPromo: e.target.checked })}
                    />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '13px', color: formData.ignoreOtherPromo ? 'var(--color-danger)' : 'var(--text-main)' }}>
                        {locale === 'id' ? "Monopoli Total — Batalkan SEMUA Promo Lain Jika Ini Berlaku" : "Total Monopoly — Cancel ALL Other Promos When This Applies"}
                      </div>
                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                        {locale === 'id' ? 'Berbeda dari "Eksklusif" yang hanya berlaku di level total belanja: opsi ini me-nolkan ' : 'Unlike "Exclusive", which only applies at the order-total level, this option zeroes out '}<strong>{locale === 'id' ? "semua promo lain tanpa terkecuali" : "all other promos without exception"}</strong>{locale === 'id' ? ' — termasuk diskon per item, voucher, dan semua promo aktif lainnya. Gunakan hanya untuk flash sale total atau program override khusus.' : ' — including per-item discounts, vouchers, and all other active promos. Use only for full flash sales or special override programs.'}
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            )}

            {/* TAB 2: PRODUCT & CATEGORY SCOPE */}
            {activeModalTab === 'SCOPE' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ background: 'var(--bg-canvas)', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--brand-ocean)', marginBottom: '8px' }}>
                    {locale === 'id' ? "PILIH TARGET CAKUPAN PRODUK" : "SELECT PRODUCT SCOPE TARGET"}
                  </div>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    {[
                      { key: 'ALL_CATALOG', label: (locale === 'id' ? 'Seluruh Katalog Produk' : 'Entire Product Catalog'), desc: (locale === 'id' ? 'Berlaku untuk semua produk di toko' : 'Applies to all products in the store') },
                      { key: 'SPECIFIC_CATEGORIES', label: isId ? 'Kategori Tertentu (+ Sub-Kategori)' : 'Specific Categories (+ Sub-Categories)', desc: isId ? 'Pilih kategori (otomatis mencakup sub-kategori turunan)' : 'Select categories (automatically includes sub-categories)' },
                      { key: 'SPECIFIC_PRODUCTS', label: isId ? 'Produk Tertentu' : 'Specific Products', desc: isId ? 'Pilih produk-produk spesifik' : 'Select specific individual products' },
                    ].map((mode) => (
                      <button
                        key={mode.key}
                        type="button"
                        onClick={() => setFormData({ ...formData, scopeMode: mode.key as any })}
                        className={`btn ${formData.scopeMode === mode.key ? 'btn-primary' : 'btn-ghost'}`}
                        style={{
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          padding: '10px 14px',
                          border: formData.scopeMode === mode.key ? '2px solid var(--brand-ocean)' : '1px solid var(--border-color)',
                          borderRadius: 'var(--radius-md)',
                          flex: '1 1 200px',
                        }}
                      >
                        <strong style={{ fontSize: '13px' }}>{mode.label}</strong>
                        <span style={{ fontSize: '11px', opacity: 0.8, marginTop: '2px' }}>{mode.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Scope Mode 1: SPECIFIC CATEGORIES */}
                {formData.scopeMode === 'SPECIFIC_CATEGORIES' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', border: '1px solid var(--border-color)', padding: '16px', borderRadius: 'var(--radius-md)', background: 'var(--bg-card)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <label className="form-label" style={{ fontWeight: 700, margin: 0 }}>
                          {locale === 'id' ? "1. Pilih Kategori Produk yang Termasuk (Multi-Selection) *" : "1. Select Included Product Categories (Multi-Selection) *"}
                        </label>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                          Seluruh produk di bawah kategori ini beserta <strong>{locale === 'id' ? "sub-kategori turunannya" : "its sub-categories"}</strong> akan otomatis mendapatkan diskon.
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() => setFormData({ ...formData, includedCategoryIds: categories.map((c) => c.id) })}
                        >
                          {locale === 'id' ? "Pilih Semua" : "Select All"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => setFormData({ ...formData, includedCategoryIds: [] })}
                        >
                          {locale === 'id' ? "Hapus Pilihan" : "Clear Selection"}
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      className="form-input form-input-sm"
                      placeholder={isId ? 'Cari nama kategori...' : 'Search category name...'}
                      value={catSearch}
                      onChange={(e) => setCatSearch(e.target.value)}
                    />

                    <div style={{ maxHeight: '150px', overflowY: 'auto', display: 'flex', gap: '8px', flexWrap: 'wrap', padding: '10px', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                      {filteredCategories.length === 0 ? (
                        <div style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{locale === 'id' ? "Tidak ada kategori ditemukan." : "No categories found."}</div>
                      ) : (
                        filteredCategories.map((c) => {
                          const checked = formData.includedCategoryIds.includes(c.id);
                          return (
                            <label
                              key={c.id}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                fontSize: '12px',
                                padding: '4px 10px',
                                background: checked ? 'var(--color-primary-subtle)' : 'var(--bg-surface)',
                                border: checked ? '1px solid var(--brand-ocean)' : '1px solid var(--border-color)',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontWeight: checked ? 700 : 400,
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setFormData({ ...formData, includedCategoryIds: [...formData.includedCategoryIds, c.id] });
                                  } else {
                                    setFormData({ ...formData, includedCategoryIds: formData.includedCategoryIds.filter((id) => id !== c.id) });
                                  }
                                }}
                              />
                              <span>{c.name}</span>
                            </label>
                          );
                        })
                      )}
                    </div>

                    {/* Selected Categories Chips */}
                    {formData.includedCategoryIds.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: 'var(--bg-canvas)', padding: '10px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                        <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                          ✓ {formData.includedCategoryIds.length} Kategori Terpilih (+ Sub-Kategori Turunannya):
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {formData.includedCategoryIds.map((catId) => {
                            const cat = categories.find((c) => c.id === catId);
                            return (
                              <span
                                key={catId}
                                className="badge badge-sand"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 8px', fontSize: '12px' }}
                              >
                                {cat?.name || catId}
                                <button
                                  type="button"
                                  onClick={() => setFormData({ ...formData, includedCategoryIds: formData.includedCategoryIds.filter((id) => id !== catId) })}
                                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 700, padding: 0, marginLeft: '2px' }}
                                >
                                  ✕
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Category scope container end */}
                  </div>
                )}

                {/* Scope Mode 2: SPECIFIC PRODUCTS */}
                {formData.scopeMode === 'SPECIFIC_PRODUCTS' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', border: '1px solid var(--border-color)', padding: '16px', borderRadius: 'var(--radius-md)', background: 'var(--bg-card)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <label className="form-label" style={{ fontWeight: 700, margin: 0 }}>
                          {locale === 'id' ? "1. Pilih Produk-Produk Tertentu yang Mendapat Diskon (Multi-Selection) *" : "1. Select Specific Products That Get the Discount (Multi-Selection) *"}
                        </label>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                          {locale === 'id' ? "Hanya produk yang dipilih berikut ini yang akan mendapatkan diskon promo." : "Only the products selected below receive the promo discount."}
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => setFormData({ ...formData, includedProductIds: [] })}
                        >
                          Hapus Pilihan ({formData.includedProductIds.length})
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      className="form-input form-input-sm"
                      placeholder={isId ? 'Cari nama produk atau SKU...' : 'Search product name or SKU...'}
                      value={prodSearch}
                      onChange={(e) => setProdSearch(e.target.value)}
                    />

                    <div style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px', padding: '10px', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                      {filteredIncludedProducts.length === 0 ? (
                        <div style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{locale === 'id' ? "Tidak ada produk ditemukan." : "No products found."}</div>
                      ) : (
                        filteredIncludedProducts.slice(0, 50).map((p) => {
                          const checked = formData.includedProductIds.includes(p.id);
                          return (
                            <label
                              key={p.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                                fontSize: '12px',
                                padding: '6px 10px',
                                background: checked ? 'var(--color-primary-subtle)' : 'var(--bg-surface)',
                                border: checked ? '1px solid var(--brand-ocean)' : '1px solid var(--border-color)',
                                borderRadius: '4px',
                                cursor: 'pointer',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setFormData({ ...formData, includedProductIds: [...formData.includedProductIds, p.id] });
                                    } else {
                                      setFormData({ ...formData, includedProductIds: formData.includedProductIds.filter((id) => id !== p.id) });
                                    }
                                  }}
                                />
                                <strong>{p.name}</strong>
                                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                                  SKU: {p.sku || '-'}
                                </span>
                              </div>
                              <span style={{ fontWeight: 600, color: 'var(--brand-ocean)' }}>
                                Rp {(p.sellingPrice || 0).toLocaleString('id-ID')}
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>

                    {/* Selected Products Chips Bar */}
                    {formData.includedProductIds.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: 'var(--bg-canvas)', padding: '10px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                        <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                          ✓ {formData.includedProductIds.length} Produk Spesifik Terpilih:
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {formData.includedProductIds.map((prodId) => {
                            const p = products.find((prod) => prod.id === prodId);
                            return (
                              <span
                                key={prodId}
                                className="badge badge-primary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 8px', fontSize: '12px' }}
                              >
                                {p ? `${p.name} (${p.sku || p.code || 'SKU'})` : prodId}
                                <button
                                  type="button"
                                  onClick={() => setFormData({ ...formData, includedProductIds: formData.includedProductIds.filter((id) => id !== prodId) })}
                                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 700, padding: 0, marginLeft: '2px', color: '#fff' }}
                                >
                                  ✕
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Excluded Products Section (Applicable for ALL_CATALOG and SPECIFIC_CATEGORIES) */}
                {formData.scopeMode !== 'SPECIFIC_PRODUCTS' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', border: '1px solid var(--border-color)', padding: '16px', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <label className="form-label" style={{ fontWeight: 700, margin: 0, color: 'var(--danger)' }}>
                          {locale === 'id' ? "Produk Tertentu yang Dikecualikan dalam Kategori / Katalog (Tidak Dapat Diskon)" : "Specific Products Excluded within the Category / Catalog (No Discount)"}
                        </label>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                          Pilih produk-produk tertentu yang <strong>{locale === 'id' ? "tidak boleh" : "must not"}</strong> mendapatkan diskon promo ini meskipun kategorinya masuk.
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => setFormData({ ...formData, excludedProductIds: [] })}
                        >
                          Hapus Pengecualian ({formData.excludedProductIds.length})
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      className="form-input form-input-sm"
                      placeholder={isId ? 'Cari produk yang ingin dikecualikan...' : 'Search products to exclude...'}
                      value={excludedProdSearch}
                      onChange={(e) => setExcludedProdSearch(e.target.value)}
                    />

                    <div style={{ maxHeight: '160px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px', padding: '10px', background: 'var(--bg-canvas)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                      {filteredExcludedProducts.length === 0 ? (
                        <div style={{ color: 'var(--text-muted)', fontSize: '12px', padding: '8px' }}>
                          {formData.scopeMode === 'SPECIFIC_CATEGORIES' && formData.includedCategoryIds.length === 0
                            ? (locale === 'id' ? 'Silakan centang minimal 1 kategori di atas terlebih dahulu untuk memfilter produk yang dapat dikecualikan.' : 'Please check at least 1 category above to filter products that can be excluded.')
                            : (locale === 'id' ? 'Tidak ada produk ditemukan dalam cakupan kategori yang dipilih.' : 'No products found in the selected categories.')}
                        </div>
                      ) : (
                        filteredExcludedProducts.slice(0, 50).map((p) => {
                          const checked = formData.excludedProductIds.includes(p.id);
                          return (
                            <label
                              key={p.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                                fontSize: '12px',
                                padding: '6px 10px',
                                background: checked ? 'var(--color-danger-subtle)' : 'var(--bg-surface)',
                                border: checked ? '1px solid var(--color-danger)' : '1px solid var(--border-color)',
                                borderRadius: '4px',
                                cursor: 'pointer',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setFormData({ ...formData, excludedProductIds: [...formData.excludedProductIds, p.id] });
                                    } else {
                                      setFormData({ ...formData, excludedProductIds: formData.excludedProductIds.filter((id) => id !== p.id) });
                                    }
                                  }}
                                />
                                <strong>{p.name}</strong>
                                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                                  SKU: {p.sku || '-'}
                                </span>
                              </div>
                              {checked && <span className="badge badge-danger" style={{ fontSize: '10px' }}>Dikecualikan</span>}
                            </label>
                          );
                        })
                      )}
                    </div>

                    {/* Excluded Products Chips Bar */}
                    {formData.excludedProductIds.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: 'var(--color-danger-subtle)', padding: '10px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-danger)' }}>
                        <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--danger)' }}>
                          {formData.excludedProductIds.length} Produk Dikecualikan dari Diskon:
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {formData.excludedProductIds.map((prodId) => {
                            const p = products.find((prod) => prod.id === prodId);
                            return (
                              <span
                                key={prodId}
                                className="badge badge-danger"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 8px', fontSize: '12px' }}
                              >
                                {p ? `${p.name} (${p.sku || p.code || 'SKU'})` : prodId}
                                <button
                                  type="button"
                                  onClick={() => setFormData({ ...formData, excludedProductIds: formData.excludedProductIds.filter((id) => id !== prodId) })}
                                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 700, padding: 0, marginLeft: '2px', color: '#fff' }}
                                >
                                  ✕
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: CHANNELS, OUTLETS & CUSTOMER TIERS */}
            {activeModalTab === 'CHANNELS' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* 1. CAKUPAN SALURAN PENJUALAN & TIPE PESANAN (SALES CHANNELS & RESTAURANT ORDER TYPE SCOPES) */}
                <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '10px' }}>
                    <div style={{ fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {locale === 'id' ? 'Cakupan Saluran Penjualan & Tipe Pesanan' : 'Sales Channel & Order Type Scopes'}
                    </div>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                      {locale === 'id'
                        ? 'Konfigurasikan pembatasan tipe pesanan restoran (Dine-In/Take-Away), saluran penjualan ritel, dan pesanan delivery.'
                        : 'Configure restrictions for restaurant order types (Dine-In/Take-Away), retail sales channels, and delivery orders.'}
                    </p>
                  </div>

                  {/* 1.1 Batasi Saluran Penjualan Tertentu (isChannelExclusive) */}
                  <div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '13px' }}>
                      <input
                        type="checkbox"
                        checked={formData.isChannelExclusive}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFormData({
                            ...formData,
                            isChannelExclusive: checked,
                            ...(checked ? { restaurantOrderType: 'ALL', applicableForDelivery: false } : {}),
                          });
                        }}
                      />
                      <span>{locale === 'id' ? 'Batasi Hanya untuk Saluran Penjualan Tertentu?' : 'Restrict to Specific Sales Channels?'}</span>
                    </label>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 24px' }}>
                      {locale === 'id'
                        ? 'Jika dicentang, promo hanya berlaku pada saluran penjualan yang dipilih (misal: Kasir Toko Fisik, Toko Online, GoFood, GrabFood, ShopeeFood, dll.). Opsi tipe resto & delivery di bawah akan dinonaktifkan karena sudah dikendalikan oleh saluran ini.'
                        : 'If checked, promo applies only to selected sales channels (e.g. Store POS, Online, GoFood, GrabFood, etc.). Resto and delivery options below will be disabled as they are controlled by these channels.'}
                    </p>
                    {formData.isChannelExclusive && (
                      <div style={{ marginTop: '10px', marginLeft: '24px' }}>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          {locale === 'id' ? 'Pilih saluran penjualan yang diizinkan:' : 'Select allowed sales channels:'}
                        </p>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          {salesChannels.map((c) => {
                            const checked = formData.salesChannelIds.includes(c.id);
                            return (
                              <label
                                key={c.id}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontSize: '12px',
                                  padding: '6px 12px',
                                  background: checked ? 'var(--color-primary-subtle)' : 'var(--bg-surface)',
                                  border: checked ? '1px solid var(--brand-ocean)' : '1px solid var(--border-color)',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  fontWeight: checked ? 700 : 400,
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setFormData({ ...formData, salesChannelIds: [...formData.salesChannelIds, c.id] });
                                    } else {
                                      setFormData({ ...formData, salesChannelIds: formData.salesChannelIds.filter((id) => id !== c.id) });
                                    }
                                  }}
                                />
                                <span>{c.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 1.2 Restaurant Order Type Scope (Disabled jika isChannelExclusive) */}
                  <div style={{ borderTop: '1px dashed var(--border-subtle)', paddingTop: '12px', opacity: formData.isChannelExclusive ? 0.45 : 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <label style={{ fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px', margin: 0 }}>
                        {locale === 'id' ? 'Tipe Pesanan Restoran (Restaurant Order Type Scope)' : 'Restaurant Order Type Scope'}
                      </label>
                      {formData.isChannelExclusive && (
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                          {locale === 'id' ? 'Dinonaktifkan (Dibatasi oleh Saluran Penjualan di atas)' : 'Disabled (Controlled by Sales Channels above)'}
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                      {formData.isChannelExclusive
                        ? (locale === 'id'
                            ? 'Pilihan ini dinonaktifkan karena promo telah dibatasi secara spesifik ke Saluran Penjualan tertentu di atas.'
                            : 'This option is disabled because promo is restricted to specific sales channels above.')
                        : (locale === 'id'
                            ? 'Pilih apakah promo umum berlaku untuk semua tipe pesanan restoran, hanya makan di meja (Dine-In), atau hanya bungkus bawa pulang (Take-Away):'
                            : 'Choose whether general promo applies to all restaurant order types, Dine-In only, or Take-Away only:')}
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' }}>
                      {[
                        { key: 'ALL', label: (locale === 'id' ? 'Semua (Dine-In & Take-Away)' : 'All (Dine-In & Take-Away)') },
                        { key: 'DINE_IN', label: (locale === 'id' ? 'Hanya Dine-In (Meja)' : 'Dine-In Only (Table)') },
                        { key: 'TAKE_AWAY', label: 'Hanya Take-Away (Bungkus)' },
                      ].map((opt) => {
                        const isSelected = (formData.restaurantOrderType || 'ALL') === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            disabled={formData.isChannelExclusive}
                            className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => !formData.isChannelExclusive && setFormData({ ...formData, restaurantOrderType: opt.key as any })}
                            style={{
                              fontWeight: isSelected ? 700 : 500,
                              padding: '8px 12px',
                              textAlign: 'center',
                              cursor: formData.isChannelExclusive ? 'not-allowed' : 'pointer',
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    {!formData.isChannelExclusive && (
                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
                        {locale === 'id'
                          ? 'Konsistensi Logika: Promo dievaluasi berdasarkan jenis keranjang. Jika pesanan meja (Dine-In) memiliki sebagian makanan yang dibungkus, transaksi tetap dianggap Dine-In.'
                          : 'Logic Consistency: Evaluated by order dining type. If a Dine-In table order includes items to take away, the order is still treated as Dine-In.'}
                      </p>
                    )}
                  </div>

                  {/* 1.3 Delivery Promotion Rules (Disabled jika isChannelExclusive) */}
                  <div style={{ borderTop: '1px dashed var(--border-subtle)', paddingTop: '12px', opacity: formData.isChannelExclusive ? 0.45 : 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: formData.isChannelExclusive ? 'not-allowed' : 'pointer', fontWeight: 700, fontSize: '13px', margin: 0 }}>
                        <input
                          type="checkbox"
                          disabled={formData.isChannelExclusive}
                          checked={!formData.isChannelExclusive && formData.applicableForDelivery}
                          onChange={(e) => {
                            if (!formData.isChannelExclusive) {
                              setFormData({
                                ...formData,
                                applicableForDelivery: e.target.checked,
                              });
                            }
                          }}
                        />
                        <span>{locale === 'id' ? 'Berlaku untuk Pesanan Delivery / Pengiriman' : 'Applicable for Delivery Orders'}</span>
                      </label>
                      {formData.isChannelExclusive && (
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                          {locale === 'id' ? 'Dinonaktifkan (Dibatasi oleh Saluran Penjualan di atas)' : 'Disabled (Controlled by Sales Channels above)'}
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 24px', marginBottom: 0 }}>
                      {formData.isChannelExclusive
                        ? (locale === 'id'
                            ? 'Opsi ini dinonaktifkan karena status delivery dikendalikan langsung oleh Saluran Penjualan yang Anda pilih di atas.'
                            : 'This option is disabled because delivery status is controlled directly by selected Sales Channels above.')
                        : (locale === 'id'
                            ? 'Secara default, promo toko umum tidak berlaku untuk pesanan online delivery kecuali dicentang. Diskon promo dan min. belanja dihitung setelah harga ditambah markup channel delivery.'
                            : 'By default, general store promo does not apply to delivery unless checked. Discount and min. spend are calculated after delivery channel markup is applied.')}
                    </p>

                    {/* Channel Selection for Delivery */}
                    {!formData.isChannelExclusive && formData.applicableForDelivery && (
                      <div style={{ marginTop: '12px', paddingLeft: '24px' }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '6px' }}>
                          {locale === 'id' ? 'Pilih Saluran Delivery yang Berhak (Kosongkan jika berlaku untuk semua saluran delivery):' : 'Select Eligible Delivery Channels (Leave empty for all delivery channels):'}
                        </div>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          {salesChannels.map((c) => {
                            const checked = formData.deliveryChannelIds.includes(c.id);
                            return (
                              <label
                                key={c.id}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontSize: '12px',
                                  padding: '6px 12px',
                                  background: checked ? 'var(--color-primary-subtle)' : 'var(--bg-surface)',
                                  border: checked ? '1px solid var(--brand-ocean)' : '1px solid var(--border-color)',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  fontWeight: checked ? 700 : 400,
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setFormData({ ...formData, deliveryChannelIds: [...formData.deliveryChannelIds, c.id] });
                                    } else {
                                      setFormData({ ...formData, deliveryChannelIds: formData.deliveryChannelIds.filter((id) => id !== c.id) });
                                    }
                                  }}
                                />
                                <span>{c.name}</span>
                              </label>
                            );
                          })}
                        </div>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px', marginBottom: 0 }}>
                          {locale === 'id' ? 'Kosongkan jika ingin promo berlaku di seluruh layanan delivery. Centang channel tertentu jika hanya berlaku di GoFood, GrabFood, atau ShopeeFood saja.' : 'Leave empty to apply to all delivery services. Select specific channels if limited to GoFood, GrabFood, etc.'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Outlets Scope */}
                <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '13px' }}>
                    <input
                      type="checkbox"
                      checked={formData.isOutletExclusive}
                      onChange={(e) => setFormData({ ...formData, isOutletExclusive: e.target.checked })}
                    />
                    <span>{isId ? 'Batasi Hanya untuk Outlet / Cabang Tertentu?' : 'Restrict to Specific Outlets / Branches?'}</span>
                  </label>
                  {formData.isOutletExclusive && (
                    <div style={{ marginTop: '12px' }}>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                        {locale === 'id' ? "Pilih outlet-outlet yang diizinkan menggunakan promo ini:" : "Select outlets allowed to use this promo:"}
                      </p>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {outlets.map((o) => {
                          const checked = formData.outletIds.includes(o.id);
                          return (
                            <label
                              key={o.id}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                fontSize: '12px',
                                padding: '6px 12px',
                                background: checked ? 'var(--color-primary-subtle)' : 'var(--bg-surface)',
                                border: checked ? '1px solid var(--brand-ocean)' : '1px solid var(--border-color)',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontWeight: checked ? 700 : 400,
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setFormData({ ...formData, outletIds: [...formData.outletIds, o.id] });
                                  } else {
                                    setFormData({ ...formData, outletIds: formData.outletIds.filter((id) => id !== o.id) });
                                  }
                                }}
                              />
                              <span>{o.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Member Tiers Scope */}
                <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '13px' }}>
                    <input
                      type="checkbox"
                      checked={formData.isCustomerTierExclusive}
                      onChange={(e) => setFormData({ ...formData, isCustomerTierExclusive: e.target.checked })}
                    />
                    <span>Batasi Khusus Member Tier Tertentu?</span>
                  </label>
                  {formData.isCustomerTierExclusive && (
                    <div style={{ marginTop: '12px' }}>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                        {locale === 'id' ? "Pilih tingkatan keanggotaan loyalty yang berhak mendapatkan promo:" : "Select loyalty membership tiers eligible for the promo:"}
                      </p>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {memberTiers.length === 0 ? (
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{locale === 'id' ? "Belum ada tier member dikonfigurasi di menu Loyalty." : "No member tiers configured in the Loyalty menu yet."}</div>
                        ) : (
                          memberTiers.map((tier) => {
                            const checked = formData.allowedCustomerTierIds.includes(tier.id || tier.name);
                            const tierIdVal = tier.id || tier.name;
                            return (
                              <label
                                key={tierIdVal}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontSize: '12px',
                                  padding: '6px 12px',
                                  background: checked ? 'var(--color-primary-subtle)' : 'var(--bg-surface)',
                                  border: checked ? '1px solid var(--brand-ocean)' : '1px solid var(--border-color)',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  fontWeight: checked ? 700 : 400,
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setFormData({ ...formData, allowedCustomerTierIds: [...formData.allowedCustomerTierIds, tierIdVal] });
                                    } else {
                                      setFormData({ ...formData, allowedCustomerTierIds: formData.allowedCustomerTierIds.filter((id) => id !== tierIdVal) });
                                    }
                                  }}
                                />
                                <span>{tier.name}</span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: PERIOD & QUOTAS */}
            {activeModalTab === 'QUOTA' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="grid-2" style={{ gap: '16px' }}>
                  <div className="form-group">
                    <label className="form-label">{locale === 'id' ? "Tanggal Mulai Berlaku" : "Start Date"}</label>
                    <input
                      type="date"
                      className="form-input"
                      value={formData.startDate}
                      onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">{locale === 'id' ? "Tanggal Berakhir" : "End Date"}</label>
                    <input
                      type="date"
                      className="form-input"
                      value={formData.endDate}
                      onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ background: 'var(--bg-canvas)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--brand-ocean)', marginBottom: '6px' }}>
                    {formData.isVoucher && formData.voucherMode === 'UNIQUE_SERIALS'
                      ? (isId ? 'BATAS KUOTA PENERBITAN & KLAIM NOMOR SERI UNIK' : 'UNIQUE SERIAL ISSUANCE & REDEMPTION LIMITS')
                      : (isId ? 'BATAS KUOTA PENGGUNAAN PERIODIK' : 'PERIODIC USAGE LIMITS')}
                  </div>

                  {formData.isVoucher && formData.voucherMode === 'UNIQUE_SERIALS' ? (
                    <div>
                      <div
                        style={{
                          background: 'var(--bg-subtle)',
                          padding: '12px 14px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border-subtle)',
                          marginBottom: '16px',
                          fontSize: '12px',
                          color: 'var(--text-main)',
                          lineHeight: 1.5,
                        }}
                      >
                        <strong>{isId ? 'Mode Voucher Seri Unik (Single-Use):' : 'Unique Serial Voucher Mode (Single-Use):'}</strong>{' '}
                        {isId
                          ? 'Setiap tiket/nomor seri hanya berlaku 1 kali pakai. Kuota periodik (reset harian, mingguan, bulanan) dinonaktifkan otomatis agar tiket fisik/digital yang sah tidak ditolak di kasir POS.'
                          : 'Each ticket serial is strictly single-use. Periodic reset quotas (daily, weekly, monthly) are automatically disabled so valid physical/digital vouchers are never rejected at the POS checkout.'}
                      </div>

                      <div className="grid-2" style={{ gap: '14px' }}>
                        <div className="form-group">
                          <label className="form-label">
                            {isId ? 'Plafon Maksimal Tiket Diterbitkan (0 = Tak Terbatas)' : 'Max Generated Serials Quota (0 = Unlimited)'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            className="form-input"
                            value={formData.usageLimitGlobal}
                            onChange={(e) => setFormData({ ...formData, usageLimitGlobal: parseInt(e.target.value) || 0 })}
                          />
                          <small style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                            {formData.usageLimitGlobal === 0
                              ? (isId ? '✓ Tak Terbatas (Admin bebas generate tiket kapan saja)' : '✓ Unlimited (Admin can generate tickets anytime)')
                              : (isId ? `Maksimal ${formData.usageLimitGlobal} tiket voucher dapat digenerate` : `Max ${formData.usageLimitGlobal} voucher tickets can be generated`)}
                          </small>
                        </div>

                        <div className="form-group">
                          <label className="form-label">
                            {isId ? 'Maks Klaim per Pelanggan (0 = Bebas / Tak Terbatas)' : 'Max Redemptions per Customer (0 = Unlimited)'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            className="form-input"
                            value={formData.usageLimitPerCustomer}
                            onChange={(e) => setFormData({ ...formData, usageLimitPerCustomer: parseInt(e.target.value) || 0 })}
                          />
                          <small style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                            {formData.usageLimitPerCustomer === 0
                              ? (isId ? '✓ Bebas klaim per pelanggan' : '✓ Unlimited claims per customer')
                              : (isId ? `Maksimal ${formData.usageLimitPerCustomer} tiket per akun member` : `Max ${formData.usageLimitPerCustomer} tickets per member account`)}
                          </small>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '14px' }}>
                        <strong>{isId ? 'Aturan Kuota:' : 'Quota Rules:'}</strong>{' '}
                        {isId
                          ? 'Jika bernilai 0 atau dikosongkan, kuota dihitung sebagai Tak Terbatas (Unlimited).'
                          : 'If set to 0 or left empty, quota is calculated as Unlimited.'}
                      </p>

                      <div className="grid-3" style={{ gap: '14px' }}>
                        <div className="form-group">
                          <label className="form-label">{isId ? 'Total Kuota Global (0 = Tak Terbatas)' : 'Total Global Quota (0 = Unlimited)'}</label>
                          <input
                            type="number"
                            min="0"
                            className="form-input"
                            value={formData.usageLimitGlobal}
                            onChange={(e) => setFormData({ ...formData, usageLimitGlobal: parseInt(e.target.value) || 0 })}
                          />
                          <small style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                            {formData.usageLimitGlobal === 0 ? (isId ? '✓ Tak Terbatas' : '✓ Unlimited') : (isId ? `Maks ${formData.usageLimitGlobal}x total` : `Max ${formData.usageLimitGlobal}x total`)}
                          </small>
                        </div>

                        <div className="form-group">
                          <label className="form-label">{isId ? 'Maks Pakai per Pelanggan (0 = Tak Terbatas)' : 'Max Usage per Customer (0 = Unlimited)'}</label>
                          <input
                            type="number"
                            min="0"
                            className="form-input"
                            value={formData.usageLimitPerCustomer}
                            onChange={(e) => setFormData({ ...formData, usageLimitPerCustomer: parseInt(e.target.value) || 0 })}
                          />
                          <small style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                            {formData.usageLimitPerCustomer === 0 ? (isId ? '✓ Tak Terbatas' : '✓ Unlimited') : (isId ? `Maks ${formData.usageLimitPerCustomer}x per user` : `Max ${formData.usageLimitPerCustomer}x per user`)}
                          </small>
                        </div>

                        <div className="form-group">
                          <label className="form-label">{isId ? 'Kuota Reset Harian (0 = Tak Terbatas)' : 'Daily Reset Quota (0 = Unlimited)'}</label>
                          <input
                            type="number"
                            min="0"
                            className="form-input"
                            value={formData.usageLimitPerDay}
                            onChange={(e) => setFormData({ ...formData, usageLimitPerDay: parseInt(e.target.value) || 0 })}
                          />
                          <small style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                            {formData.usageLimitPerDay === 0 ? (isId ? '✓ Tak Terbatas' : '✓ Unlimited') : (isId ? `Reset ${formData.usageLimitPerDay}x per hari` : `Reset ${formData.usageLimitPerDay}x per day`)}
                          </small>
                        </div>

                        <div className="form-group">
                          <label className="form-label">{isId ? 'Kuota Reset Mingguan (0 = Bebas)' : 'Weekly Reset Quota (0 = Unlimited)'}</label>
                          <input
                            type="number"
                            min="0"
                            className="form-input"
                            value={formData.usageLimitPerWeek}
                            onChange={(e) => setFormData({ ...formData, usageLimitPerWeek: parseInt(e.target.value) || 0 })}
                          />
                        </div>

                        <div className="form-group">
                          <label className="form-label">{isId ? 'Kuota Reset Bulanan (0 = Bebas)' : 'Monthly Reset Quota (0 = Unlimited)'}</label>
                          <input
                            type="number"
                            min="0"
                            className="form-input"
                            value={formData.usageLimitPerMonth}
                            onChange={(e) => setFormData({ ...formData, usageLimitPerMonth: parseInt(e.target.value) || 0 })}
                          />
                        </div>

                        <div className="form-group">
                          <label className="form-label">{isId ? 'Maks Pakai User per Hari (0 = Bebas)' : 'Max User Usage per Day (0 = Unlimited)'}</label>
                          <input
                            type="number"
                            min="0"
                            className="form-input"
                            value={formData.usageLimitPerCustomerPerDay}
                            onChange={(e) => setFormData({ ...formData, usageLimitPerCustomerPerDay: parseInt(e.target.value) || 0 })}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: TIERS (Volume Tiering) */}
            {activeModalTab === 'TIERS' && formData.type === 'TIERED_DISCOUNT' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: 700 }}>{isId ? 'Tingkatan Diskon Bertingkat (Volume Tiering)' : 'Tiered Discount Levels (Volume Tiering)'}</h4>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => {
                      const nextNum = formData.tiers.length + 1;
                      setFormData({
                        ...formData,
                        tiers: [...formData.tiers, { tierNumber: nextNum, minThreshold: nextNum * 5, discountValue: nextNum * 5, tierType: 'QUANTITY' }],
                      });
                    }}
                  >
                    {locale === 'id' ? "+ Tambah Tingkatan" : "+ Add Tier"}
                  </button>
                </div>

                <div className="table-responsive">
                  <table className="data-table" style={{ fontSize: '12px' }}>
                    <thead>
                      <tr>
                        <th>{locale === 'id' ? 'Tingkat' : 'Tier'}</th>
                        <th>{locale === 'id' ? 'Min. Kuantitas (Threshold)' : 'Min. Quantity (Threshold)'}</th>
                        <th>{locale === 'id' ? 'Nilai Diskon (%)' : 'Discount Value (%)'}</th>
                        <th>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {formData.tiers.map((tier, idx) => (
                        <tr key={idx}>
                          <td><strong>Tier #{tier.tierNumber}</strong></td>
                          <td>
                            <input
                              type="number"
                              min="1"
                              className="form-input form-input-sm"
                              style={{ width: '100px' }}
                              value={tier.minThreshold}
                              onChange={(e) => {
                                const val = parseInt(e.target.value) || 0;
                                const newTiers = formData.tiers.map((t, i) =>
                                  i === idx ? { ...t, minThreshold: val } : t
                                );
                                setFormData({ ...formData, tiers: newTiers });
                              }}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              className="form-input form-input-sm"
                              style={{ width: '100px' }}
                              value={tier.discountValue}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                const newTiers = formData.tiers.map((t, i) =>
                                  i === idx ? { ...t, discountValue: val } : t
                                );
                                setFormData({ ...formData, tiers: newTiers });
                              }}
                            />
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-xs"
                              onClick={() => {
                                setFormData({ ...formData, tiers: formData.tiers.filter((_, i) => i !== idx) });
                              }}
                              disabled={formData.tiers.length <= 1}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Modal Footer */}
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn btn-secondary"
                disabled={isSubmitting}
              >
                {locale === 'id' ? "Batal" : "Cancel"}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? (locale === 'id' ? "Menyimpan..." : "Saving...") : (locale === 'id' ? "✓ Simpan Promosi" : "✓ Save Promotion")}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Voucher Management & Print Modal */}
      {voucherManagementPromo && (
        <VoucherManagementModal
          isOpen={!!voucherManagementPromo}
          onClose={() => setVoucherManagementPromo(null)}
          promotion={voucherManagementPromo}
          onPromotionUpdated={loadData}
          locale={locale}
        />
      )}

      {/* Standardized Confirmation Modal */}
      <ConfirmationModal
        isOpen={!!promoToDeactivate}
        title={locale === 'id' ? 'Nonaktifkan Promosi / Voucher' : 'Deactivate Promotion / Voucher'}
        message={
          promoToDeactivate
            ? (locale === 'id'
                ? `Apakah Anda yakin ingin menonaktifkan promosi '${promoToDeactivate.name}' (${promoToDeactivate.code})? Promosi ini tidak akan dapat digunakan lagi di kasir.`
                : `Are you sure you want to deactivate promotion '${promoToDeactivate.name}' (${promoToDeactivate.code})? It will no longer apply at checkout.`)
            : ''
        }
        confirmLabel={locale === 'id' ? 'Ya, Nonaktifkan' : 'Yes, Deactivate'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="warning"
        isLoading={isDeactivatingPromo}
        onConfirm={confirmDeactivatePromo}
        onCancel={() => setPromoToDeactivate(null)}
      />

      <ConfirmationModal
        isOpen={!!promoToActivate}
        title={locale === 'id' ? 'Aktifkan Kembali Promosi / Voucher' : 'Reactivate Promotion / Voucher'}
        message={
          promoToActivate
            ? (locale === 'id'
                ? `Aktifkan kembali promosi '${promoToActivate.name}' (${promoToActivate.code})? Promosi akan kembali dapat digunakan di kasir sesuai syarat dan periodenya.`
                : `Reactivate promotion '${promoToActivate.name}' (${promoToActivate.code})? It will apply at checkout again according to its rules and period.`)
            : ''
        }
        confirmLabel={locale === 'id' ? 'Ya, Aktifkan' : 'Yes, Reactivate'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="success"
        isLoading={isActivatingPromo}
        onConfirm={confirmActivatePromo}
        onCancel={() => setPromoToActivate(null)}
      />
    </div>
  );
}
