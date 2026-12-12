'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { useToast } from '@/lib/toast-context';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';

export interface VariantOutletPriceItem {
  id?: string;
  variantId?: string;
  outletId: string;
  purchasePrice?: number | null;
  sellingPrice?: number | null;
  valuationCost?: number | null;
  taxRate?: number | null;
  minStock?: number | null;
  maxStock?: number | null;
  isActive: boolean;
  outlet?: { id: string; name: string; code: string };
}

export interface VariantListItem {
  id: string;
  productId: string;
  sku: string;
  barcode?: string | null;
  name?: string | null;
  variantName?: string | null;
  imageUrl?: string | null;
  priceExtra?: number;
  priceExtraTotal?: number;
  finalPrice: number;
  costPrice?: number | null;
  weight?: number | null;
  isActive: boolean;
  stockOnHand?: number;
  quantityOnHand?: number;
  stockAvailable?: number;
  availableStock?: number;
  outletPrices?: VariantOutletPriceItem[];
  product?: {
    id: string;
    sku: string;
    barcode?: string | null;
    name: string;
    baseSellingPrice: number;
    basePurchasePrice: number;
    category?: { id: string; name: string };
    baseUom?: { id: string; name: string; code: string };
  };
  combinations?: Array<{
    id: string;
    attributeValue: {
      id: string;
      name: string;
      code: string;
      colorHex?: string | null;
      attribute: {
        id: string;
        name: string;
        code: string;
        displayType: string;
      };
    };
  }>;
}

export default function VariantsPage() {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const { hasPermission, activeOutlet } = useAuth();

  const [variants, setVariants] = useState<VariantListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [filterActive, setFilterActive] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);

  // Outlets metadata & filter
  const [outlets, setOutlets] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [selectedOutletFilter, setSelectedOutletFilter] = useState<string>('');

  // Filter harga outlet mengikuti outlet aktif di Header (bukan daftar outlet terpisah)
  useEffect(() => {
    setSelectedOutletFilter((prev) => (prev && prev !== activeOutlet?.id ? (activeOutlet?.id || '') : prev));
  }, [activeOutlet?.id]);

  // Parent products for filter
  const [parentProducts, setParentProducts] = useState<Array<{ id: string; name: string; sku: string }>>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>('');

  // Edit Modal State
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingVariant, setEditingVariant] = useState<VariantListItem | null>(null);
  const [variantOutletPrices, setVariantOutletPrices] = useState<VariantOutletPriceItem[]>([]);
  const [activeEditOutletId, setActiveEditOutletId] = useState<string>('');
  const [loadingOutletPrices, setLoadingOutletPrices] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Valuation Adjustment Modal State
  const [valAdjustModalOpen, setValAdjustModalOpen] = useState(false);
  const [valAdjustVariant, setValAdjustVariant] = useState<VariantListItem | null>(null);
  const [valAdjustOutletId, setValAdjustOutletId] = useState<string>('');
  const [valAdjustCost, setValAdjustCost] = useState<number | ''>('');
  const [valAdjustReason, setValAdjustReason] = useState<string>('');
  const [isAdjustingVal, setIsAdjustingVal] = useState(false);

  const [formData, setFormData] = useState<{
    sku: string;
    barcode: string;
    imageUrl: string;
    costPrice: number | '';
    weight: number | '';
    isActive: boolean;
  }>({
    sku: '',
    barcode: '',
    imageUrl: '',
    costPrice: '',
    weight: '',
    isActive: true,
  });

  const canManage = hasPermission('variant.manage');

  const loadMetadata = async () => {
    try {
      const [prodRes, outletRes] = await Promise.all([
        api.get<any>('/catalog/products?limit=250&hasVariants=true').catch(() => null),
        api.get<any>('/company/outlets').catch(() => null),
      ]);
      const items = prodRes?.items || prodRes?.data || (Array.isArray(prodRes) ? prodRes : []);
      setParentProducts(items);

      const outletList = Array.isArray(outletRes) ? outletRes : (outletRes?.items || outletRes?.data || []);
      setOutlets(outletList);
      if (outletList.length > 0 && !activeEditOutletId) {
        setActiveEditOutletId(outletList[0].id);
      }
    } catch (e) {
      // Ignore
    }
  };

  const loadVariants = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.append('page', String(page));
      params.append('limit', String(limit));
      if (search) params.append('search', search);
      if (selectedProductId) params.append('productId', selectedProductId);
      if (selectedOutletFilter) params.append('outletId', selectedOutletFilter);
      if (filterActive !== 'ALL') params.append('isActive', filterActive === 'ACTIVE' ? 'true' : 'false');

      const res = await api.get<any>(
        `/catalog/variants?${params.toString()}`
      );
      const items = res?.items || res?.data || (Array.isArray(res) ? res : []);
      const totalCount = res?.total ?? res?.meta?.total ?? items.length;
      setVariants(items);
      setTotal(totalCount);
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memuat daftar varian produk' : 'Failed to load product variants'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetadata();
  }, []);

  useEffect(() => {
    loadVariants();
  }, [page, limit, search, selectedProductId, selectedOutletFilter, filterActive]);

  const handleVariantImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setFormError('Ukuran gambar maksimal 2MB');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setFormData((prev) => ({ ...prev, imageUrl: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  const openEditModal = async (v: VariantListItem) => {
    setEditingVariant(v);
    const skuSuffix = v.sku.split('-').slice(1).join('-');
    const defaultBarcode = v.barcode || (v.product?.barcode ? `${v.product.barcode}-${skuSuffix || 'VAR'}` : v.sku);
    setFormData({
      sku: v.sku,
      barcode: v.barcode || defaultBarcode,
      imageUrl: v.imageUrl || '',
      costPrice: v.costPrice ?? '',
      weight: v.weight ?? '',
      isActive: v.isActive,
    });
    setFormError(null);
    setEditModalOpen(true);

    // Fetch outlet prices for this variant
    setLoadingOutletPrices(true);
    try {
      const res = await api.get<any[]>(`/catalog/variants/${v.id}/outlets`);
      const prices = Array.isArray(res) ? res : [];
      setVariantOutletPrices(prices);
      if (selectedOutletFilter) {
        setActiveEditOutletId(selectedOutletFilter);
      } else if (!activeEditOutletId && prices[0]?.outletId) {
        setActiveEditOutletId(prices[0].outletId);
      } else if (!activeEditOutletId && outlets[0]?.id) {
        setActiveEditOutletId(outlets[0].id);
      }
    } catch (err) {
      console.warn('Gagal memuat harga outlet varian:', err);
    } finally {
      setLoadingOutletPrices(false);
    }
  };

  const openValuationAdjustModal = (v: VariantListItem, outletId: string, currentVal: number | '') => {
    setValAdjustVariant(v);
    const targetOtId = outletId || activeEditOutletId || (outlets[0]?.id || '');
    setValAdjustOutletId(targetOtId);
    setValAdjustCost(typeof currentVal === 'number' ? currentVal : (v.costPrice || v.product?.basePurchasePrice || 0));
    setValAdjustReason('');
    setValAdjustModalOpen(true);
  };

  const handleSaveValuationAdjust = async () => {
    if (!valAdjustVariant || !valAdjustOutletId) return;
    setIsAdjustingVal(true);
    try {
      await api.post(`/catalog/variants/${valAdjustVariant.id}/outlets/${valAdjustOutletId}/valuation`, {
        valuationCost: Number(valAdjustCost),
        reason: valAdjustReason.trim() || undefined,
      });

      // Update in local state
      setVariantOutletPrices((prev) =>
        prev.map((op) =>
          op.outletId === valAdjustOutletId ? { ...op, valuationCost: Number(valAdjustCost) } : op,
        ),
      );

      showToast('success', (locale === 'id' ? 'Nilai valuasi HPP varian dan mutasi stok penyesuaian berhasil dicatat!' : "Variant COGS valuation and stock adjustment movement recorded successfully!"));
      setValAdjustModalOpen(false);
      loadVariants();
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal menyesuaikan nilai valuasi HPP varian' : 'Failed to adjust variant COGS valuation'));
    } finally {
      setIsAdjustingVal(false);
    }
  };

  const handleSaveVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVariant) return;

    setIsSaving(true);
    setFormError(null);

    try {
      const skuSuffix = editingVariant.sku.split('-').slice(1).join('-');
      const defaultBarcode = editingVariant.product?.barcode
        ? `${editingVariant.product.barcode}-${skuSuffix || 'VAR'}`
        : editingVariant.sku;
      const barcodeToSave = formData.barcode.trim() || defaultBarcode;

      await api.put(`/catalog/variants/${editingVariant.id}`, {
        sku: formData.sku.trim() || undefined,
        barcode: barcodeToSave,
        imageUrl: formData.imageUrl.trim() || null,
        costPrice: formData.costPrice === '' ? null : Number(formData.costPrice),
        weight: formData.weight === '' ? null : Number(formData.weight),
        isActive: formData.isActive,
      });

      // Also persist outlet prices for current outlet
      const curOutletPrice = variantOutletPrices.find((op) => op.outletId === activeEditOutletId);
      if (curOutletPrice && activeEditOutletId) {
        await api.put(`/catalog/variants/${editingVariant.id}/outlets/${activeEditOutletId}`, {
          purchasePrice: typeof curOutletPrice.purchasePrice === 'number' ? curOutletPrice.purchasePrice : null,
          sellingPrice: typeof curOutletPrice.sellingPrice === 'number' ? curOutletPrice.sellingPrice : null,
          valuationCost: typeof curOutletPrice.valuationCost === 'number' ? curOutletPrice.valuationCost : null,
          minStock: typeof curOutletPrice.minStock === 'number' ? curOutletPrice.minStock : null,
          maxStock: typeof curOutletPrice.maxStock === 'number' ? curOutletPrice.maxStock : null,
          isActive: Boolean(curOutletPrice.isActive),
        }).catch((err) => console.warn('Gagal menyimpan harga outlet varian:', err));
      }

      showToast('success', (locale === 'id' ? `Varian '${formData.sku}' berhasil diperbarui` : `Variant '${formData.sku}' updated successfully`));
      setEditModalOpen(false);
      loadVariants();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan varian' : 'Failed to save variant'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header & Breadcrumb */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-muted)', marginBottom: '8px' }}>
          <Link href="/catalog/products" style={{ color: 'inherit', textDecoration: 'none' }}>{locale === 'id' ? "Katalog Produk" : "Product Catalog"}</Link>
          <span>/</span>
          <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>{locale === 'id' ? "Daftar Varian Produk" : "Product Variants"}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
              {locale === 'id' ? "Daftar Varian Produk" : "Product Variants"}
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '14px', color: 'var(--text-muted)' }}>
              {locale === 'id' ? "Seluruh SKU kombinasi varian hasil perkalian matriks atribut dengan barcode, foto, dan HPP masing-masing." : "All variant SKU combinations generated from the attribute matrix, each with its own barcode, photo, and COGS."}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <Link href="/catalog/attributes" className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>{locale === 'id' ? "Kelola Master Atribut" : "Manage Attribute Master"}</span>
            </Link>
            <Link href="/catalog/products" className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
              <span>{locale === 'id' ? "Kelola Produk Induk" : "Manage Parent Products"}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '12px',
          marginBottom: '20px',
          backgroundColor: 'var(--bg-surface)',
          padding: '16px 20px',
          borderRadius: '12px',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 240px', minWidth: '220px' }}>
          <input
            type="text"
            placeholder={locale === 'id' ? 'Cari SKU, Barcode, atau nama varian...' : 'Search SKU, Barcode, or variant name...'}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            style={{
              width: '100%',
              padding: '9px 12px 9px 36px',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-main)',
              fontSize: '13px',
              outline: 'none',
            }}
          />
        </div>

        {/* Parent Product Filter (Searchable) */}
        <div style={{ minWidth: '260px', flex: '1 1 240px' }}>
          <SearchableSelect
            options={[
              { value: '', label: (locale === 'id' ? "Semua Produk Induk" : "All Parent Products") },
              ...parentProducts.map((p) => ({
                value: p.id,
                label: p.name,
                subLabel: p.sku,
              })),
            ]}
            value={selectedProductId}
            onChange={(val) => {
              setSelectedProductId(val);
              setPage(1);
            }}
            placeholder={locale === 'id' ? "Semua Produk Induk" : "All Parent Products"}
            searchPlaceholder={locale === 'id' ? "Ketik untuk mencari produk..." : 'Type to search products...'}
          />
        </div>

        {/* Outlet Filter */}
        {activeOutlet?.id && (
          <div style={{ minWidth: '180px' }}>
            <select
              value={selectedOutletFilter}
              onChange={(e) => {
                setSelectedOutletFilter(e.target.value);
                setPage(1);
              }}
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-subtle)',
                backgroundColor: 'var(--bg-card)',
                color: 'var(--text-main)',
                fontSize: '13px',
                outline: 'none',
              }}
            >
              <option value="">{locale === 'id' ? 'Harga & HPP Master' : 'Master Price & COGS'}</option>
              {activeOutlet?.id && (
                <option value={activeOutlet.id}>
                  {locale === 'id' ? 'Harga Outlet Aktif' : 'Active Outlet Price'} ({activeOutlet.name})
                </option>
              )}
            </select>
          </div>
        )}

        {/* Active Status Filter */}
        <div>
          <select
            value={filterActive}
            onChange={(e) => {
              setFilterActive(e.target.value);
              setPage(1);
            }}
            style={{
              padding: '9px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-main)',
              fontSize: '13px',
              outline: 'none',
            }}
          >
            <option value="ALL">{locale === 'id' ? "Semua Status" : "All Statuses"}</option>
            <option value="ACTIVE">{locale === 'id' ? "Aktif Saja" : "Active Only"}</option>
            <option value="INACTIVE">{locale === 'id' ? "Non-aktif Saja" : "Inactive Only"}</option>
          </select>
        </div>

        <div style={{ marginLeft: 'auto', fontSize: '13px', color: 'var(--text-muted)' }}>
          Total Varian: <strong style={{ color: 'var(--text-main)' }}>{total}</strong>
        </div>
      </div>

      {/* Main Variants Table */}
      <div
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderRadius: '12px',
          border: '1px solid var(--border-subtle)',
          overflow: 'hidden',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{locale === 'id' ? 'Foto' : 'Photo'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{locale === 'id' ? 'Produk Induk' : 'Parent Product'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{locale === 'id' ? 'Kombinasi Nilai Atribut' : 'Attribute Values'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>SKU & Barcode</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>{locale === 'id' ? 'HPP / Valuasi Outlet' : 'COGS / Valuation'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>{locale === 'id' ? 'Penyesuaian (+/-)' : 'Adjustment (+/-)'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>{locale === 'id' ? 'Harga Akhir' : 'Final Price'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'center' }}>{locale === 'id' ? 'Stok Fisik' : 'Physical Stock'}</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'center' }}>Status</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <div className="spinner" style={{ margin: '0 auto 12px' }} />
                    <div>{locale === 'id' ? "Memuat daftar varian produk..." : "Loading product variants..."}</div>
                  </td>
                </tr>
              ) : variants.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <div style={{ fontSize: '32px', marginBottom: '8px' }}>🧩</div>
                    <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{locale === 'id' ? "Belum Ada Varian Produk Ditemukan" : "No Product Variants Found"}</div>
                    <div style={{ fontSize: '13px', marginTop: '4px' }}>
                      Buka menu Produk, edit produk dan centang opsi &apos;Produk ini memiliki beberapa varian&apos; pada tab Atribut &amp; Varian.
                    </div>
                  </td>
                </tr>
              ) : (
                variants.map((v) => {
                  const extraNum = Number(v.priceExtraTotal ?? v.priceExtra) || 0;
                  const finalNum = Number(v.finalPrice) || 0;
                  const stockNum = Number(v.stockOnHand ?? v.quantityOnHand ?? v.availableStock) || 0;
                  return (
                    <tr
                      key={v.id}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        opacity: v.isActive ? 1 : 0.6,
                        transition: 'background 0.15s ease',
                      }}
                    >
                      {/* Image */}
                      <td style={{ padding: '12px 18px', width: '56px' }}>
                        <div
                          style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '8px',
                            backgroundColor: 'var(--bg-card)',
                            border: '1px solid var(--border-subtle)',
                            display: 'grid',
                            placeItems: 'center',
                            overflow: 'hidden',
                          }}
                        >
                          {v.imageUrl ? (
                            <img src={v.imageUrl} alt={v.sku} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <span style={{ fontSize: '16px' }}>🧩</span>
                          )}
                        </div>
                      </td>

                      {/* Parent Product */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '13px' }}>
                          {v.product?.name || (locale === 'id' ? 'Produk Induk' : 'Parent Product')}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          Dasar: Rp {(Number(v.product?.baseSellingPrice) || 0).toLocaleString('id-ID')}
                        </div>
                      </td>

                      {/* Attribute Combinations */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {v.combinations && v.combinations.length > 0 ? (
                            v.combinations.map((comb) => (
                              <span
                                key={comb.id}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '3px 8px',
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  backgroundColor: 'var(--color-info-bg)',
                                  border: '1px solid rgba(37, 141, 203, 0.25)',
                                  color: 'var(--brand-ocean)',
                                  fontWeight: 600,
                                }}
                              >
                                {comb.attributeValue.colorHex && (
                                  <span
                                    style={{
                                      width: '10px',
                                      height: '10px',
                                      borderRadius: '50%',
                                      backgroundColor: comb.attributeValue.colorHex,
                                      border: '1px solid rgba(0,0,0,0.2)',
                                      display: 'inline-block',
                                    }}
                                  />
                                )}
                                <span>{comb.attributeValue.attribute?.name}: <strong>{comb.attributeValue.name}</strong></span>
                              </span>
                            ))
                          ) : (
                            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>-</span>
                          )}
                        </div>
                      </td>

                      {/* SKU & Barcode */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ fontWeight: 700, fontFamily: 'monospace', color: 'var(--brand-ocean)', fontSize: '12px' }}>
                          {v.sku}
                        </div>
                        {v.barcode ? (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                            {v.barcode}
                          </div>
                        ) : (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                            {v.product?.barcode ? `${v.product.barcode}-${v.sku.split('-').slice(1).join('-') || 'VAR'}` : v.sku}
                            <span style={{ fontSize: '10px', marginLeft: '4px', color: 'var(--brand-ocean)', opacity: 0.85, fontWeight: 600 }}>
                              (Default)
                            </span>
                          </div>
                        )}
                      </td>

                      {/* HPP / Valuasi Outlet */}
                      <td style={{ padding: '14px 18px', textAlign: 'right', fontSize: '13px' }}>
                        {(() => {
                          const opMatch = selectedOutletFilter && v.outletPrices
                            ? v.outletPrices.find((p) => p.outletId === selectedOutletFilter)
                            : (v.outletPrices && v.outletPrices.length > 0 ? v.outletPrices[0] : undefined);

                          const effectiveVal = typeof opMatch?.valuationCost === 'number' && opMatch.valuationCost > 0
                            ? opMatch.valuationCost
                            : (typeof v.costPrice === 'number' && v.costPrice > 0 ? v.costPrice : (v.product?.basePurchasePrice || 0));

                          return (
                            <div>
                              <strong style={{ color: 'var(--brand-ocean)', fontSize: '13px' }}>
                                Rp {Math.round(effectiveVal).toLocaleString('id-ID')}
                              </strong>
                              {opMatch?.outlet?.name ? (
                                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                                  {opMatch.outlet.name}
                                </div>
                              ) : (
                                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                                  Master HPP
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Price Extra */}
                      <td style={{ padding: '14px 18px', textAlign: 'right', fontSize: '13px' }}>
                        <span
                          style={{
                            fontWeight: 700,
                            color: extraNum > 0 ? 'var(--color-success)' : extraNum < 0 ? 'var(--color-danger)' : 'var(--text-muted)',
                          }}
                        >
                          {extraNum > 0 ? `+Rp ${extraNum.toLocaleString('id-ID')}` : extraNum < 0 ? `-Rp ${Math.abs(extraNum).toLocaleString('id-ID')}` : 'Rp 0'}
                        </span>
                      </td>

                      {/* Final Price */}
                      <td style={{ padding: '14px 18px', textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)', fontSize: '14px' }}>
                        Rp {finalNum.toLocaleString('id-ID')}
                      </td>

                      {/* Stock on hand */}
                      <td style={{ padding: '14px 18px', textAlign: 'center', fontSize: '13px' }}>
                        <span style={{ fontWeight: 700, color: stockNum > 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                          {stockNum}
                        </span>
                      </td>

                      {/* Active Status */}
                      <td style={{ padding: '14px 18px', textAlign: 'center' }}>
                        <span
                          style={{
                            padding: '3px 10px',
                            borderRadius: '20px',
                            fontSize: '11px',
                            fontWeight: 700,
                            color: v.isActive ? 'var(--color-success)' : 'var(--color-danger)',
                            backgroundColor: v.isActive ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                          }}
                        >
                          {v.isActive ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                        </span>
                      </td>

                      {/* Action */}
                      <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                        {canManage ? (
                          <ActionMenu
                            actions={[
                              {
                                label: (locale === 'id' ? 'Edit Detail Varian' : 'Edit Variant Details'),
                                onClick: () => openEditModal(v),
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                  </svg>
                                ),
                              },
                            ]}
                          />
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <Pagination
          currentPage={page}
          totalItems={total}
          pageSize={limit}
          onPageChange={setPage}
          onPageSizeChange={(sz) => {
            setLimit(sz);
            setPage(1);
          }}
          itemLabel={locale === 'id' ? 'varian' : 'variants'}
        />
      </div>

      {/* Modal: Edit Variant Details */}
      <ModalPortal isOpen={editModalOpen} onClose={() => setEditModalOpen(false)} zIndex={100000}>
        <form
          onSubmit={handleSaveVariant}
          style={{
            maxWidth: '680px',
            width: '92vw',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            overflow: 'hidden',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            style={{
              padding: '18px 24px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                {locale === 'id' ? "Edit Detail Varian Produk" : "Edit Product Variant Details"}
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {editingVariant?.product?.name} • SKU: {editingVariant?.sku}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0 }}
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div style={{ padding: '24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {formError && (
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--color-danger-bg)',
                  border: '1px solid #EF4444',
                  color: 'var(--color-danger)',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                {formError}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                SKU Varian <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <input
                type="text"
                required
                value={formData.sku}
                onChange={(e) => setFormData((prev) => ({ ...prev, sku: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontSize: '13px',
                  fontFamily: 'monospace',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                {locale === 'id' ? "Barcode Scanner Khusus (EAN / UPC / Kode Batang)" : "Dedicated Barcode (EAN / UPC)"}
              </label>
              <input
                type="text"
                placeholder={
                  editingVariant?.product?.barcode
                    ? `${editingVariant.product.barcode}-${editingVariant.sku.split('-').slice(1).join('-') || 'VAR'}`
                    : editingVariant?.sku || 'Barcode Scanner...'
                }
                value={formData.barcode}
                onChange={(e) => setFormData((prev) => ({ ...prev, barcode: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontSize: '13px',
                  fontFamily: 'monospace',
                }}
              />
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                {locale === 'id' ? "Jika barcode ini di-scan oleh kasir POS, varian ini akan otomatis ditambahkan ke keranjang belanja. Jika kosong, defaultnya otomatis menggunakan gabungan Barcode / SKU varian." : "When this barcode is scanned at the POS, this variant is added to the cart automatically. If empty, the variant Barcode / SKU is used by default."}
              </span>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                {locale === 'id' ? "Foto Khusus Varian" : "Variant Photo"}
              </label>
              <div style={{ display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
                {formData.imageUrl ? (
                  <div style={{ position: 'relative', width: '70px', height: '70px', flexShrink: 0 }}>
                    <img
                      src={formData.imageUrl}
                      alt={locale === 'id' ? "Preview Varian" : 'Variant Preview'}
                      style={{
                        width: '100%',
                        height: '100%',
                        borderRadius: '8px',
                        objectFit: 'cover',
                        border: '1px solid var(--border-subtle)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setFormData((prev) => ({ ...prev, imageUrl: '' }))}
                      style={{
                        position: 'absolute',
                        top: '-6px',
                        right: '-6px',
                        background: 'var(--color-danger)',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '50%',
                        width: '20px',
                        height: '20px',
                        fontSize: '10px',
                        cursor: 'pointer',
                        display: 'grid',
                        placeItems: 'center',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.25)',
                      }}
                      title={locale === 'id' ? "Hapus Foto" : "Remove Photo"}
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <div
                    style={{
                      width: '70px',
                      height: '70px',
                      borderRadius: '8px',
                      border: '2px dashed var(--border-subtle)',
                      display: 'grid',
                      placeItems: 'center',
                      color: 'var(--text-muted)',
                      fontSize: '24px',
                      flexShrink: 0,
                      backgroundColor: 'var(--bg-subtle)',
                    }}
                  >
                    📷
                  </div>
                )}

                <div style={{ flex: 1, minWidth: '220px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label
                      className="btn btn-secondary btn-sm"
                      style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', margin: 0 }}
                    >
                      <span>{locale === 'id' ? "Pilih Foto Gambar" : "Choose Image"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleVariantImageChange}
                        style={{ display: 'none' }}
                      />
                    </label>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Maks. 2MB (JPG, PNG, WEBP)</span>
                  </div>
                  <input
                    type="url"
                    placeholder="Atau tautan URL gambar web..."
                    value={formData.imageUrl}
                    onChange={(e) => setFormData((prev) => ({ ...prev, imageUrl: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: '6px',
                      border: '1px solid var(--border-subtle)',
                      backgroundColor: 'var(--bg-card)',
                      color: 'var(--text-main)',
                      fontSize: '12px',
                    }}
                  />
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                  HPP / Biaya Pokok (Opsional)
                </label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', fontSize: '12px', color: 'var(--text-muted)' }}>
                    Rp
                  </span>
                  <input
                    type="number"
                    min="0"
                    placeholder="Sesuai produk induk jika kosong"
                    value={formData.costPrice}
                    onChange={(e) => setFormData((prev) => ({ ...prev, costPrice: e.target.value === '' ? '' : Number(e.target.value) }))}
                    style={{
                      width: '100%',
                      padding: '9px 12px 9px 34px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-subtle)',
                      backgroundColor: 'var(--bg-card)',
                      color: 'var(--text-main)',
                      fontSize: '13px',
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                  Berat Fisik (Gram)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="250"
                  value={formData.weight}
                  onChange={(e) => setFormData((prev) => ({ ...prev, weight: e.target.value === '' ? '' : Number(e.target.value) }))}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '13px',
                  }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px' }}>
              <input
                type="checkbox"
                id="variant-active-toggle"
                checked={formData.isActive}
                onChange={(e) => setFormData((prev) => ({ ...prev, isActive: e.target.checked }))}
                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
              />
              <label htmlFor="variant-active-toggle" style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer' }}>
                Varian Aktif dan Siap Dijual di Kasir POS (Master)
              </label>
            </div>

            {/* SECTION: NILAI VALUASI HPP & PENGATURAN PER OUTLET */}
            <div
              style={{
                marginTop: '10px',
                padding: '18px',
                borderRadius: '12px',
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0, color: 'var(--brand-ocean)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    Nilai Valuasi HPP &amp; Pengaturan Outlet
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                    {locale === 'id' ? "Atur nilai valuasi HPP dan harga khusus varian ini per outlet cabang." : "Set COGS valuation and variant-specific prices per outlet."}
                  </p>
                </div>

                {outlets.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Outlet:</span>
                    <select
                      className="form-input"
                      style={{ padding: '4px 10px', fontSize: '12px', fontWeight: 700, minWidth: '160px', height: '32px' }}
                      value={activeEditOutletId}
                      onChange={(e) => setActiveEditOutletId(e.target.value)}
                    >
                      {outlets.map((ot) => (
                        <option key={ot.id} value={ot.id}>
                          {ot.name} ({ot.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Card Pengaturan Outlet yang Dipilih */}
              {loadingOutletPrices ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                  Memuat data harga &amp; valuasi outlet...
                </div>
              ) : (() => {
                const curOp = variantOutletPrices.find((p) => p.outletId === activeEditOutletId) || {
                  outletId: activeEditOutletId,
                  valuationCost: typeof formData.costPrice === 'number' ? formData.costPrice : (editingVariant?.product?.basePurchasePrice || 0),
                  sellingPrice: editingVariant?.finalPrice || 0,
                  purchasePrice: typeof formData.costPrice === 'number' ? formData.costPrice : (editingVariant?.product?.basePurchasePrice || 0),
                  minStock: null,
                  maxStock: null,
                  isActive: true,
                };

                const updateCurOp = (field: string, val: any) => {
                  setVariantOutletPrices((prev) => {
                    const existingIndex = prev.findIndex((p) => p.outletId === activeEditOutletId);
                    if (existingIndex >= 0) {
                      return prev.map((p, idx) => (idx === existingIndex ? { ...p, [field]: val } : p));
                    } else {
                      return [...prev, { outletId: activeEditOutletId, isActive: true, [field]: val }];
                    }
                  });
                };

                const curOutletName = outlets.find((o) => o.id === activeEditOutletId)?.name || (locale === 'id' ? 'Outlet Aktif' : 'Active Outlet');

                return (
                  <div
                    style={{
                      padding: '14px',
                      borderRadius: '10px',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    {/* Nilai Valuasi HPP Outlet */}
                    <div style={{ padding: '12px', borderRadius: '8px', backgroundColor: 'var(--color-info-bg)', border: '1px solid rgba(37, 141, 203, 0.2)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <label style={{ fontSize: '12.5px', fontWeight: 700, margin: 0, color: 'var(--brand-ocean)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          Nilai Valuasi HPP Outlet ({curOutletName})
                        </label>
                        {editingVariant && (
                          <button
                            type="button"
                            className="btn btn-primary-outline btn-xs"
                            style={{ fontSize: '11px', padding: '2px 8px', fontWeight: 700 }}
                            onClick={() => openValuationAdjustModal(editingVariant, activeEditOutletId, curOp.valuationCost ?? '')}
                            title={locale === 'id' ? "Lakukan penyesuaian nilai valuasi dengan pencatatan mutasi stok resmi" : "Adjust valuation with an official recorded stock movement"}
                          >
                            Sesuaikan Valuasi
                          </button>
                        )}
                      </div>
                      <div style={{ position: 'relative' }}>
                        <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', fontSize: '12px', color: 'var(--text-muted)' }}>
                          Rp
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="form-input"
                          style={{ paddingLeft: '34px', fontWeight: 700, fontSize: '13px' }}
                          placeholder={`Default: Rp ${(typeof formData.costPrice === 'number' ? formData.costPrice : (editingVariant?.product?.basePurchasePrice || 0)).toLocaleString('id-ID')}`}
                          value={curOp.valuationCost ?? ''}
                          onChange={(e) => updateCurOp('valuationCost', e.target.value === '' ? '' : parseFloat(e.target.value))}
                        />
                      </div>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                        Nilai unit persediaan aktual varian ini di {curOutletName} untuk pencatatan buku besar dan laporan laba kotor.
                      </span>
                    </div>

                    {/* Harga Jual & Harga Beli Outlet */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                          <label style={{ fontSize: '12px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                            {locale === 'id' ? "Harga Jual Outlet (Rp)" : "Outlet Selling Price (Rp)"}
                          </label>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            style={{ fontSize: '10px', padding: '1px 6px', color: 'var(--brand-ocean)' }}
                            onClick={() => updateCurOp('sellingPrice', editingVariant?.finalPrice || 0)}
                          >
                            Ikuti Master
                          </button>
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="form-input"
                          placeholder={`Master: Rp ${(editingVariant?.finalPrice || 0).toLocaleString('id-ID')}`}
                          value={curOp.sellingPrice ?? ''}
                          onChange={(e) => updateCurOp('sellingPrice', e.target.value === '' ? '' : parseFloat(e.target.value))}
                        />
                      </div>

                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                          <label style={{ fontSize: '12px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                            {locale === 'id' ? "Harga Beli / PO Outlet (Rp)" : "Outlet Purchase / PO Price (Rp)"}
                          </label>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            style={{ fontSize: '10px', padding: '1px 6px', color: 'var(--brand-ocean)' }}
                            onClick={() => updateCurOp('purchasePrice', typeof formData.costPrice === 'number' ? formData.costPrice : (editingVariant?.product?.basePurchasePrice || 0))}
                          >
                            Ikuti Master
                          </button>
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="form-input"
                          placeholder={`Master: Rp ${(typeof formData.costPrice === 'number' ? formData.costPrice : (editingVariant?.product?.basePurchasePrice || 0)).toLocaleString('id-ID')}`}
                          value={curOp.purchasePrice ?? ''}
                          onChange={(e) => updateCurOp('purchasePrice', e.target.value === '' ? '' : parseFloat(e.target.value))}
                        />
                      </div>
                    </div>

                    {/* Status Aktif di Outlet */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                      <input
                        type="checkbox"
                        id={`outlet-active-${activeEditOutletId}`}
                        checked={curOp.isActive ?? true}
                        onChange={(e) => updateCurOp('isActive', e.target.checked)}
                        style={{ width: '15px', height: '15px', cursor: 'pointer' }}
                      />
                      <label htmlFor={`outlet-active-${activeEditOutletId}`} style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer' }}>
                        Varian Aktif dan Tersedia Dijual di {curOutletName}
                      </label>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '16px 24px',
              borderTop: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px',
            }}
          >
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setEditModalOpen(false)}
              disabled={isSaving}
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSaving}
              style={{ fontWeight: 700, minWidth: '130px' }}
            >
              {isSaving ? 'Menyimpan...' : (locale === 'id' ? 'Simpan Varian' : 'Save Variant')}
            </button>
          </div>
        </form>
      </ModalPortal>

      {/* Modal: Adjust Valuation Cost for Variant */}
      <ModalPortal isOpen={valAdjustModalOpen} onClose={() => setValAdjustModalOpen(false)} zIndex={110000}>
        <div
          style={{
            maxWidth: '520px',
            width: '92vw',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            overflow: 'hidden',
            margin: 'auto',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <h2 style={{ fontSize: '17px', fontWeight: 700, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                {locale === 'id' ? "Penyesuaian Nilai Valuasi HPP Varian" : "Variant COGS Valuation Adjustment"}
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {valAdjustVariant?.product?.name} • {valAdjustVariant?.variantName} ({valAdjustVariant?.sku})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setValAdjustModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ borderRadius: '50%', width: '30px', height: '30px', padding: 0 }}
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ padding: '10px 14px', borderRadius: '8px', backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', fontSize: '12px' }}>
              <div>Outlet Target: <strong>{outlets.find((o) => o.id === valAdjustOutletId)?.name || 'Outlet Utama'}</strong></div>
              <div style={{ marginTop: '2px', color: 'var(--text-muted)' }}>
                Stok Fisik Varian: <strong>{valAdjustVariant?.stockOnHand ?? valAdjustVariant?.quantityOnHand ?? 0} unit</strong>
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                {locale === 'id' ? "Nilai Valuasi HPP Baru per Unit (Rp) *" : "New COGS Valuation per Unit (Rp) *"}
              </label>
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', fontSize: '12px', color: 'var(--text-muted)' }}>
                  Rp
                </span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  className="form-input"
                  style={{ width: '100%', paddingLeft: '34px', fontWeight: 700, fontSize: '14px' }}
                  value={valAdjustCost}
                  onChange={(e) => setValAdjustCost(e.target.value === '' ? '' : parseFloat(e.target.value))}
                />
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                {locale === 'id' ? "Alasan Penyesuaian / Catatan (Opsional)" : "Adjustment Reason / Notes (Optional)"}
              </label>
              <textarea
                className="form-input"
                rows={3}
                placeholder={locale === 'id' ? "Contoh: Evaluasi biaya persediaan akhir periode atau penyesuaian harga pasar..." : "Example: End-of-period inventory cost review or market price adjustment..."}
                style={{ width: '100%', resize: 'vertical' }}
                value={valAdjustReason}
                onChange={(e) => setValAdjustReason(e.target.value)}
              />
            </div>

            <div
              style={{
                padding: '12px 14px',
                borderRadius: '8px',
                backgroundColor: 'var(--color-info-bg)',
                border: '1px solid rgba(37, 141, 203, 0.25)',
                fontSize: '11.5px',
                color: 'var(--brand-ocean)',
                lineHeight: 1.5,
              }}
            >
              <strong>{locale === 'id' ? "Audit Trail & Mutasi Stok:" : "Audit Trail & Stock Movement:"}</strong> {locale === 'id' ? "Penyesuaian ini akan langsung tercatat sebagai mutasi stok (Stock Movement) bertipe" : "This adjustment is recorded immediately as a stock movement of type"} <em>VALUATION_ADJUSTMENT</em> agar histori audit dan pembukuan persediaan tetap sinkron dan akuntabel.
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '14px 20px',
              borderTop: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px',
            }}
          >
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setValAdjustModalOpen(false)}
              disabled={isAdjustingVal}
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleSaveValuationAdjust}
              disabled={isAdjustingVal || valAdjustCost === ''}
              style={{ fontWeight: 700, minWidth: '140px' }}
            >
              {isAdjustingVal ? 'Menyimpan...' : (locale === 'id' ? 'Simpan & Catat Mutasi' : 'Save & Record Movement')}
            </button>
          </div>
        </div>
      </ModalPortal>
    </div>
  );
}
