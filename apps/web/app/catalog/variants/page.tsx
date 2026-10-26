'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';
import { useAuth } from '@/lib/auth-context';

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
  const { showToast } = useToast();
  const { hasPermission } = useAuth();

  const [variants, setVariants] = useState<VariantListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [filterActive, setFilterActive] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);

  // Parent products for filter
  const [parentProducts, setParentProducts] = useState<Array<{ id: string; name: string; sku: string }>>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>('');

  // Edit Modal State
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingVariant, setEditingVariant] = useState<VariantListItem | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

  const loadParentProducts = async () => {
    try {
      const res = await api.get<any>('/catalog/products?limit=100&hasVariants=true');
      const items = res?.items || res?.data || (Array.isArray(res) ? res : []);
      setParentProducts(items);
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
      if (filterActive !== 'ALL') params.append('isActive', filterActive === 'ACTIVE' ? 'true' : 'false');

      const res = await api.get<any>(
        `/catalog/variants?${params.toString()}`
      );
      const items = res?.items || res?.data || (Array.isArray(res) ? res : []);
      const totalCount = res?.total ?? res?.meta?.total ?? items.length;
      setVariants(items);
      setTotal(totalCount);
    } catch (err: any) {
      showToast('error', err.message || 'Gagal memuat daftar varian produk');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadParentProducts();
  }, []);

  useEffect(() => {
    loadVariants();
  }, [page, limit, search, selectedProductId, filterActive]);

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

  const openEditModal = (v: VariantListItem) => {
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

      showToast('success', `Varian '${formData.sku}' berhasil diperbarui`);
      setEditModalOpen(false);
      loadVariants();
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan varian');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header & Breadcrumb */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-muted)', marginBottom: '8px' }}>
          <Link href="/catalog/products" style={{ color: 'inherit', textDecoration: 'none' }}>Katalog Produk</Link>
          <span>/</span>
          <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>Daftar Varian Produk</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Daftar Varian Produk
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '14px', color: 'var(--text-muted)' }}>
              Seluruh SKU kombinasi varian hasil perkalian matriks atribut dengan barcode, foto, dan HPP masing-masing.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <Link href="/catalog/attributes" className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>🏷️</span>
              <span>Kelola Master Atribut</span>
            </Link>
            <Link href="/catalog/products" className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
              <span>📦</span>
              <span>Kelola Produk Induk</span>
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
          <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', opacity: 0.6 }}>🔍</span>
          <input
            type="text"
            placeholder="Cari SKU, Barcode, atau nama varian..."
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

        {/* Parent Product Filter */}
        <div style={{ minWidth: '200px' }}>
          <select
            value={selectedProductId}
            onChange={(e) => {
              setSelectedProductId(e.target.value);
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
            <option value="">Semua Produk Induk</option>
            {parentProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </select>
        </div>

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
            <option value="ALL">Semua Status</option>
            <option value="ACTIVE">Aktif Saja</option>
            <option value="INACTIVE">Nonaktif Saja</option>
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
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Foto</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Produk Induk</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Kombinasi Nilai Atribut</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>SKU & Barcode</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>Penyesuaian (+/-)</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>Harga Akhir</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'center' }}>Stok Fisik</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'center' }}>Status</th>
                <th style={{ padding: '14px 18px', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <div className="spinner" style={{ margin: '0 auto 12px' }} />
                    <div>Memuat daftar varian produk...</div>
                  </td>
                </tr>
              ) : variants.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <div style={{ fontSize: '32px', marginBottom: '8px' }}>🧩</div>
                    <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>Belum Ada Varian Produk Ditemukan</div>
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
                          {v.product?.name || 'Produk Induk'}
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
                                  backgroundColor: 'rgba(37, 141, 203, 0.08)',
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
                            🏷️ {v.barcode}
                          </div>
                        ) : (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                            🏷️ {v.product?.barcode ? `${v.product.barcode}-${v.sku.split('-').slice(1).join('-') || 'VAR'}` : v.sku}
                            <span style={{ fontSize: '10px', marginLeft: '4px', color: 'var(--brand-ocean)', opacity: 0.85, fontWeight: 600 }}>
                              (Default)
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Price Extra */}
                      <td style={{ padding: '14px 18px', textAlign: 'right', fontSize: '13px' }}>
                        <span
                          style={{
                            fontWeight: 700,
                            color: extraNum > 0 ? '#10B981' : extraNum < 0 ? '#EF4444' : 'var(--text-muted)',
                          }}
                        >
                          {extraNum > 0 ? `+Rp ${extraNum.toLocaleString('id-ID')}` : extraNum < 0 ? `-Rp ${Math.abs(extraNum).toLocaleString('id-ID')}` : 'Rp 0'}
                        </span>
                      </td>

                      {/* Final Price */}
                      <td style={{ padding: '14px 18px', textAlign: 'right', fontWeight: 800, color: 'var(--brand-ocean)', fontSize: '14px' }}>
                        Rp {finalNum.toLocaleString('id-ID')}
                      </td>

                      {/* Stock on hand */}
                      <td style={{ padding: '14px 18px', textAlign: 'center', fontSize: '13px' }}>
                        <span style={{ fontWeight: 700, color: stockNum > 0 ? '#10B981' : '#EF4444' }}>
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
                            color: v.isActive ? '#10B981' : '#EF4444',
                            backgroundColor: v.isActive ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                          }}
                        >
                          {v.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>

                      {/* Action */}
                      <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                        {canManage ? (
                          <ActionMenu
                            actions={[
                              {
                                label: 'Edit Detail Varian',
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
          itemLabel="varian"
        />
      </div>

      {/* Modal: Edit Variant Details */}
      <ModalPortal isOpen={editModalOpen} onClose={() => setEditModalOpen(false)} zIndex={100000}>
        <form
          onSubmit={handleSaveVariant}
          style={{
            maxWidth: '560px',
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
              <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                Edit Detail Varian Produk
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
                  backgroundColor: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid #EF4444',
                  color: '#EF4444',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                ⚠️ {formError}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                SKU Varian <span style={{ color: '#EF4444' }}>*</span>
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
                Barcode Scanner Khusus (EAN / UPC / Kode Batang)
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
                Jika barcode ini di-scan oleh kasir POS, varian ini akan otomatis ditambahkan ke keranjang belanja. Jika kosong, defaultnya otomatis menggunakan gabungan Barcode / SKU varian.
              </span>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: 'var(--text-main)' }}>
                Foto Khusus Varian
              </label>
              <div style={{ display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
                {formData.imageUrl ? (
                  <div style={{ position: 'relative', width: '70px', height: '70px', flexShrink: 0 }}>
                    <img
                      src={formData.imageUrl}
                      alt="Preview Varian"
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
                        background: '#EF4444',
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
                      title="Hapus Foto"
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
                      <span>📁</span>
                      <span>Pilih Foto Gambar</span>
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
                Varian Aktif dan Siap Dijual di Kasir POS
              </label>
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
              Batal
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSaving}
              style={{ fontWeight: 700, minWidth: '130px' }}
            >
              {isSaving ? 'Menyimpan...' : 'Simpan Varian'}
            </button>
          </div>
        </form>
      </ModalPortal>
    </div>
  );
}
