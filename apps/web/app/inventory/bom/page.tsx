'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/lib/toast-context';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';

interface ProductOption {
  id: string;
  code: string;
  sku: string;
  name: string;
  baseSellingPrice: number;
  basePurchasePrice: number;
  shelfLifeDays?: number | null;
  baseUomId: string;
  baseUom?: { id: string; code: string; name: string };
  hasVariants?: boolean;
  variants?: Array<{ id: string; name: string; sku?: string; isActive?: boolean }>;
  uomConversions?: Array<{
    id: string;
    fromUomId: string;
    toUomId: string;
    conversionRatio: number;
    fromUom?: { id: string; code: string; name: string };
    toUom?: { id: string; code: string; name: string };
  }>;
}

function getAvailableUomsForProduct(p?: ProductOption | null): Array<{ id: string; code: string; name: string; ratio: number; isBase: boolean }> {
  if (!p) return [];
  const list: Array<{ id: string; code: string; name: string; ratio: number; isBase: boolean }> = [];
  const baseId = p.baseUom?.id || p.baseUomId;
  const baseCode = p.baseUom?.code || p.baseUom?.name || 'Unit';
  const baseName = p.baseUom?.name || baseCode;
  if (baseId) {
    list.push({ id: baseId, code: baseCode, name: baseName, ratio: 1, isBase: true });
  }
  for (const c of (p.uomConversions || [])) {
    const fromId = c.fromUom?.id || c.fromUomId;
    const fromCode = c.fromUom?.code || c.fromUom?.name || 'Unit';
    const fromName = c.fromUom?.name || fromCode;
    const ratio = Number(c.conversionRatio) || 1;
    if (fromId && fromId !== baseId && !list.some((u) => u.id === fromId)) {
      list.push({ id: fromId, code: fromCode, name: fromName, ratio, isBase: false });
    }
  }
  return list;
}

interface UomOption {
  id: string;
  code: string;
  name: string;
  symbol?: string;
}

interface BomItemRow {
  productId: string;
  variantId?: string;
  quantity: number;
  uomId: string;
  notes: string;
}

interface BomOutputRow {
  productId: string;
  targetQuantity: number;
  uomId: string;
  costAllocationPercent: number;
  isByProduct: boolean;
}

export default function BillOfMaterialsPage() {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const formatCurrency = (val: number | any) => {
    const num = typeof val === 'number' && !isNaN(val) ? val : Number(val) || 0;
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    })
      .format(num)
      .replace(/\u00a0/g, ' ');
  };

  const [boms, setBoms] = useState<any[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [_uoms, setUoms] = useState<UomOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'KIT' | 'MANUFACTURE'>('ALL');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [formData, setFormData] = useState<{
    code: string;
    name: string;
    bomType: 'KIT' | 'MANUFACTURE';
    productId: string;
    yieldQuantity: number;
    expenseOnCompletion: boolean;
    isActive: boolean;
    notes: string;
    items: BomItemRow[];
    outputs: BomOutputRow[];
  }>({
    code: '',
    name: '',
    bomType: 'KIT',
    productId: '',
    yieldQuantity: 1,
    expenseOnCompletion: false,
    isActive: true,
    notes: '',
    items: [],
    outputs: [],
  });

  const loadMetadata = async () => {
    try {
      const [prodRes, uomRes] = await Promise.all([
        api.get<any>('/catalog/products?limit=100'),
        api.get<UomOption[]>('/catalog/uoms'),
      ]);
      setProducts(prodRes?.items || prodRes?.data || []);
      setUoms(uomRes || []);
    } catch (err) {
      console.warn('Failed to load BoM metadata:', err);
    }
  };

  const loadBoms = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.append('search', search.trim());
      if (filterType !== 'ALL') params.append('bomType', filterType);
      if (includeInactive) params.append('includeInactive', 'true');

      const res = await api.get<any[]>(`/bom?${params.toString()}`);
      setBoms(res || []);
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal memuat daftar Resep / BoM' : 'Failed to load Recipes / BoM'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetadata();
  }, []);

  useEffect(() => {
    loadBoms();
  }, [search, filterType, includeInactive]);

  useEffect(() => {
    const handleOutletChanged = () => loadBoms();
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, [search, filterType, includeInactive]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Live Batch Cost & Multi-Output Allocation Preview inside Modal
  const liveBatchCost = useMemo(() => {
    return formData.items.reduce((sum, item) => {
      const p = productMap.get(item.productId);
      const available = getAvailableUomsForProduct(p);
      const uomOpt = available.find((u) => u.id === item.uomId) || available[0];
      const ratio = uomOpt?.ratio || 1;
      const unitCost = Number(p?.basePurchasePrice || 0);
      return sum + Number(item.quantity || 0) * ratio * unitCost;
    }, 0);
  }, [formData.items, productMap]);

  const totalAllocationPercent = useMemo(() => {
    return formData.outputs.reduce((sum, o) => sum + Number(o.costAllocationPercent || 0), 0);
  }, [formData.outputs]);

  const openCreateModal = (defaultType: 'KIT' | 'MANUFACTURE' = 'KIT') => {
    setEditingId(null);
    setFormError(null);
    const defaultProd = products[0];
    setFormData({
      code: `BOM-${defaultType}-${Date.now().toString().slice(-5)}`,
      name: '',
      bomType: defaultType,
      productId: defaultType === 'KIT' ? (defaultProd?.id || '') : '',
      yieldQuantity: 1,
      expenseOnCompletion: false,
      isActive: true,
      notes: '',
      items: defaultProd
        ? [
            {
              productId: defaultProd.id,
              variantId: defaultProd.variants?.[0]?.id || '',
              quantity: 1,
              uomId: defaultProd.baseUomId || defaultProd.baseUom?.id || '',
              notes: '',
            },
          ]
        : [],
      outputs:
        defaultType === 'MANUFACTURE' && defaultProd
          ? [
              {
                productId: defaultProd.id,
                targetQuantity: 1,
                uomId: defaultProd.baseUomId || defaultProd.baseUom?.id || '',
                costAllocationPercent: 100,
                isByProduct: false,
              },
            ]
          : [],
    });
    setModalOpen(true);
  };

  const openEditModal = (bom: any) => {
    setEditingId(bom.id);
    setFormError(null);
    setFormData({
      code: bom.code || '',
      name: bom.name || '',
      bomType: bom.bomType || 'KIT',
      productId: bom.productId || '',
      yieldQuantity: Number(bom.yieldQuantity || 1),
      expenseOnCompletion: Boolean(bom.expenseOnCompletion),
      isActive: bom.isActive !== undefined ? Boolean(bom.isActive) : true,
      notes: bom.notes || '',
      items: (bom.items || []).map((i: any) => ({
        productId: i.productId,
        variantId: i.variantId || '',
        quantity: Number(i.quantity || 1),
        uomId: i.uomId || i.product?.baseUomId || '',
        notes: i.notes || '',
      })),
      outputs: (bom.outputs || []).map((o: any) => ({
        productId: o.productId,
        targetQuantity: Number(o.targetQuantity || 1),
        uomId: o.uomId || o.product?.baseUomId || '',
        costAllocationPercent: Number(o.costAllocationPercent ?? 100),
        isByProduct: Boolean(o.isByProduct),
      })),
    });
    setModalOpen(true);
  };

  const handleAddItem = () => {
    const firstProd = products[0];
    if (!firstProd) return;
    setFormData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          productId: firstProd.id,
          variantId: firstProd.variants?.[0]?.id || '',
          quantity: 1,
          uomId: firstProd.baseUomId || firstProd.baseUom?.id || '',
          notes: '',
        },
      ],
    }));
  };

  const handleUpdateItem = (index: number, field: keyof BomItemRow, value: any) => {
    setFormData((prev) => {
      const next = [...prev.items];
      const current = { ...next[index]! };
      if (field === 'productId') {
        const p = productMap.get(value);
        current.productId = value;
        // Bahan bervarian wajib memilih varian (stok dipotong per varian)
        current.variantId = p?.variants?.[0]?.id || '';
        if (p) current.uomId = p.baseUomId || p.baseUom?.id || current.uomId;
      } else {
        (current as any)[field] = value;
      }
      next[index] = current;
      return { ...prev, items: next };
    });
  };

  const handleRemoveItem = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, idx) => idx !== index),
    }));
  };

  const handleAddOutput = () => {
    const firstProd = products[0];
    if (!firstProd) return;
    const remainingPct = Math.max(0, 100 - totalAllocationPercent);
    setFormData((prev) => ({
      ...prev,
      outputs: [
        ...prev.outputs,
        {
          productId: firstProd.id,
          targetQuantity: 1,
          uomId: firstProd.baseUomId || firstProd.baseUom?.id || '',
          costAllocationPercent: remainingPct,
          isByProduct: prev.outputs.length > 0,
        },
      ],
    }));
  };

  const handleUpdateOutput = (index: number, field: keyof BomOutputRow, value: any) => {
    setFormData((prev) => {
      const next = [...prev.outputs];
      const current = { ...next[index]! };
      if (field === 'productId') {
        const p = productMap.get(value);
        current.productId = value;
        if (p) current.uomId = p.baseUomId || p.baseUom?.id || current.uomId;
      } else {
        (current as any)[field] = value;
      }
      next[index] = current;
      return { ...prev, outputs: next };
    });
  };

  const handleRemoveOutput = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      outputs: prev.outputs.filter((_, idx) => idx !== index),
    }));
  };

  const handleSaveBom = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.name.trim()) {
      setFormError((locale === 'id' ? 'Nama Resep / BoM wajib diisi.' : 'Recipe / BoM name is required.'));
      return;
    }
    if (formData.items.length === 0) {
      setFormError((locale === 'id' ? 'Minimal harus ada 1 bahan baku (komponen).' : 'At least 1 raw material (component) is required.'));
      return;
    }
    if (formData.bomType === 'KIT' && !formData.productId) {
      setFormError((locale === 'id' ? 'Resep bertipe KIT wajib memilih Produk Menu tujuan.' : 'KIT recipes must select a target Menu Product.'));
      return;
    }
    if (formData.bomType === 'MANUFACTURE' && !formData.expenseOnCompletion) {
      if (formData.outputs.length === 0) {
        setFormError((locale === 'id' ? 'Resep MANUFACTURE wajib memiliki minimal 1 produk hasil (Output).' : 'MANUFACTURE recipes must have at least 1 output product.'));
        return;
      }
      if (Math.abs(totalAllocationPercent - 100) > 0.05) {
        setFormError(`Total alokasi biaya seluruh produk output harus tepat 100% (Saat ini: ${totalAllocationPercent}%).`);
        return;
      }
    }

    setIsSaving(true);
    try {
      const payload = {
        code: formData.code.trim() || undefined,
        name: formData.name.trim(),
        bomType: formData.bomType,
        productId: formData.bomType === 'KIT' ? formData.productId : null,
        yieldQuantity: Number(formData.yieldQuantity || 1),
        expenseOnCompletion: formData.bomType === 'MANUFACTURE' ? Boolean(formData.expenseOnCompletion) : false,
        isActive: Boolean(formData.isActive),
        notes: formData.notes.trim() || null,
        items: formData.items.map((i) => ({
          productId: i.productId,
          variantId: i.variantId || null,
          quantity: Number(i.quantity),
          uomId: i.uomId || undefined,
          notes: i.notes || undefined,
        })),
        outputs:
          formData.bomType === 'MANUFACTURE'
            ? formData.outputs.map((o) => ({
                productId: o.productId,
                targetQuantity: Number(o.targetQuantity),
                uomId: o.uomId || undefined,
                costAllocationPercent: Number(o.costAllocationPercent),
                isByProduct: Boolean(o.isByProduct),
              }))
            : [],
      };

      if (editingId) {
        await api.put(`/bom/${editingId}`, payload);
        showToast('success', (locale === 'id' ? 'Resep / BoM berhasil diperbarui' : "Recipe / BoM updated successfully"));
      } else {
        await api.post('/bom', payload);
        showToast('success', (locale === 'id' ? 'Resep / BoM baru berhasil ditambahkan' : "New recipe / BoM added successfully"));
      }
      setModalOpen(false);
      loadBoms();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan Resep / BoM' : 'Failed to save Recipe / BoM'));
    } finally {
      setIsSaving(false);
    }
  };

  const paginatedBoms = useMemo(() => {
    const start = (page - 1) * pageSize;
    return boms.slice(start, start + pageSize);
  }, [boms, page, pageSize]);

  const confirmDeleteBom = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await api.delete<any>(`/bom/${deleteTarget.id}`);
      showToast('success', res?.message || (locale === 'id' ? 'Resep BoM berhasil dihapus' : 'BoM recipe deleted'));
      setDeleteTarget(null);
      loadBoms();
    } catch (err: any) {
      showToast('error', err.message || (locale === 'id' ? 'Gagal menghapus Resep BoM' : 'Failed to delete BoM recipe'));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>
            {locale === 'id' ? "Master Resep & Bill of Materials (BoM)" : "Recipe Master & Bill of Materials (BoM)"}
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {(locale === 'id' ? "Kelola resep masakan langsung per porsi (" : "Manage direct per-portion dish recipes (")}<strong>KiT / Phantom BoM</strong>{locale === 'id' ? ") dan resep produksi dapur setengah jadi / dekonstruksi bahan (" : ") and semi-finished kitchen production / ingredient deconstruction recipes ("}<strong>Manufacture & Multi-Output WIP</strong>).
          </p>
        </div>

        <div className="page-header-actions" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link href="/inventory/manufacturing" className="btn btn-secondary">
            {locale === 'id' ? "Buka Produksi Dapur (MO)" : "Open Kitchen Production (MO)"}
          </Link>
          <button type="button" onClick={() => openCreateModal('MANUFACTURE')} className="btn btn-secondary">
            {locale === 'id' ? "+ Resep Produksi WIP (Manufacture)" : "+ WIP Production Recipe (Manufacture)"}
          </button>
          <button type="button" onClick={() => openCreateModal('KIT')} className="btn btn-primary">
            {locale === 'id' ? "+ Resep Menu Masakan (KiT)" : "+ Menu Dish Recipe (KiT)"}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {[
              { id: 'ALL', label: (locale === 'id' ? 'Semua Resep BoM' : 'All BoM Recipes') },
              { id: 'KIT', label: (locale === 'id' ? "KiT (Masak Langsung per Porsi)" : "KiT (Cooked per Portion)") },
              { id: 'MANUFACTURE', label: (locale === 'id' ? "Manufacture (WIP / Multi-Output / Sambal Meja)" : "Manufacture (WIP / Multi-Output / Table Condiments)") },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id as any)}
                className={`btn btn-sm ${filterType === tab.id ? 'btn-primary' : 'btn-ghost'}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flex: '1 1 280px', maxWidth: '460px' }}>
            <input
              type="text"
              className="form-input"
              placeholder={locale === 'id' ? "Cari nama resep, kode BoM, atau nama menu..." : "Search recipe name, BoM code, or menu name..."}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
              />
              {locale === 'id' ? "Tampilkan Nonaktif" : "Show Inactive"}
            </label>
          </div>
        </div>
      </div>

      {/* BoM Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>{locale === 'id' ? 'Kode & Nama Resep' : 'Recipe Code & Name'}</th>
              <th>{locale === 'id' ? 'Tipe BoM' : 'BoM Type'}</th>
              <th>{locale === 'id' ? 'Menu Tujuan / Output Produksi' : 'Target Menu / Output'}</th>
              <th>{locale === 'id' ? 'Komponen Bahan Baku' : 'Raw Ingredients'}</th>
              <th>{locale === 'id' ? 'Estimasi HPP' : 'Est. COGS'}</th>
              <th>{locale === 'id' ? 'Ketersediaan Porsi / Batch' : 'Portion / Batch Yield'}</th>
              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? "Memuat daftar Resep & Bill of Materials..." : "Loading recipes & bills of materials..."}
                </td>
              </tr>
            ) : boms.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  Belum ada Resep / Bill of Materials. Klik tombol <strong>{locale === 'id' ? "+ Resep Menu Masakan (KiT)" : "+ Menu Dish Recipe (KiT)"}</strong> {locale === 'id' ? "atau" : "or"} <strong>{locale === 'id' ? "+ Resep Produksi WIP" : "+ WIP Production Recipe"}</strong> di kanan atas.
                </td>
              </tr>
            ) : (
              paginatedBoms.map((bom) => (
                <tr key={bom.id}>
                  <td>
                    <strong style={{ color: 'var(--brand-ocean)', display: 'block', fontFamily: 'monospace' }}>
                      {bom.code}
                    </strong>
                    <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{bom.name}</div>
                    {!bom.isActive && <span className="badge badge-danger" style={{ fontSize: '10px' }}>{locale === 'id' ? "Nonaktif" : "Inactive"}</span>}
                  </td>

                  <td>
                    {bom.bomType === 'KIT' ? (
                      <span className="badge" style={{ backgroundColor: 'var(--color-success-bg)', color: 'var(--color-success-text)', fontWeight: 700 }}>
                        KiT (Phantom / Masak Langsung)
                      </span>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                        <span className="badge" style={{ backgroundColor: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', fontWeight: 700 }}>
                          {locale === 'id' ? "Manufacture (Produksi WIP)" : "Manufacture (WIP Production)"}
                        </span>
                        {bom.expenseOnCompletion && (
                          <span className="badge badge-danger" style={{ fontSize: '10px' }}>
                            {locale === 'id' ? "Habis Pakai di Meja (Expense)" : "Table Consumable (Expense)"}
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  <td>
                    {bom.bomType === 'KIT' ? (
                      <div>
                        <div style={{ fontWeight: 700 }}>{bom.product?.name || '-'}</div>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          Yield: {bom.yieldQuantity} {bom.product?.baseUom?.code || 'Porsi'} | Harga Jual: Rp{' '}
                          {Number(bom.product?.baseSellingPrice || 0).toLocaleString(currencyLocale)}
                        </span>
                      </div>
                    ) : bom.outputs && bom.outputs.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {bom.outputs.map((out: any) => (
                          <div
                            key={out.id}
                            style={{
                              fontSize: '12px',
                              padding: '4px 8px',
                              borderRadius: '6px',
                              backgroundColor: 'var(--bg-subtle)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <strong>{out.product?.name}</strong>: {out.targetQuantity}{' '}
                            {out.uom?.code || out.product?.baseUom?.code || 'unit'}{' '}
                            <span className="badge badge-primary" style={{ fontSize: '10px', marginLeft: '4px' }}>
                              Alokasi Biaya {out.costAllocationPercent}%
                            </span>
                            {out.isByProduct && (
                              <span className="badge badge-neutral" style={{ fontSize: '10px', marginLeft: '4px' }}>
                                Co-Product
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {locale === 'id' ? "Bumbu Meja Gratis (Tanpa Stok Output)" : "Free Table Condiment (No Stock Output)"}
                      </span>
                    )}
                  </td>

                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '12px' }}>
                      {(bom.items || []).map((it: any) => (
                        <div key={it.id}>
                          • <strong>{it.product?.name}</strong>: {it.quantity}{' '}
                          {it.uom?.code || it.product?.baseUom?.code || 'unit'}{' '}
                          <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                            ({formatCurrency(it.lineCost)})
                          </span>
                        </div>
                      ))}
                    </div>
                  </td>

                  <td>
                    <strong style={{ color: 'var(--text-main)', display: 'block' }}>
                      {formatCurrency(bom.estimatedTotalBatchCost)} / batch
                    </strong>
                    {bom.bomType === 'KIT' && bom.product?.baseSellingPrice > 0 && (
                      <span style={{ fontSize: '11px', color: 'var(--color-success)', fontWeight: 600 }}>
                        Margin: {formatCurrency(bom.product.baseSellingPrice - (bom.estimatedUnitHpp || 0))}{' '}
                        ({Math.round(((bom.product.baseSellingPrice - (bom.estimatedUnitHpp || 0)) / bom.product.baseSellingPrice) * 100)}%)
                      </span>
                    )}
                  </td>

                  <td>
                    <span
                      className={`badge ${bom.estimatedPortions > 0 ? 'badge-success' : 'badge-danger'}`}
                      style={{ fontWeight: 700 }}
                    >
                      {bom.bomType === 'KIT'
                        ? (locale === 'id' ? `${bom.estimatedPortions ?? 0} Porsi Tersedia` : `${bom.estimatedPortions ?? 0} Portions Available`)
                        : `${bom.maxBatchesAvailable ?? 0} Batch Bisa Dimasak`}
                    </span>
                  </td>

                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                      {bom.bomType === 'MANUFACTURE' && (
                        <Link
                          href={`/inventory/manufacturing?bomId=${bom.id}`}
                          className="btn btn-secondary btn-sm"
                          style={{ fontSize: '12px', padding: '4px 10px' }}
                        >
                          {locale === 'id' ? "Produksi" : "Production"}
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(bom)}
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '12px', padding: '4px 8px' }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(bom)}
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '12px', padding: '4px 8px', color: 'var(--color-danger)' }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <Pagination
          currentPage={page}
          totalItems={boms.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          itemLabel={locale === 'id' ? 'resep BoM' : 'BoM recipes'}
        />
      </div>

      <ConfirmationModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteBom}
        isLoading={isDeleting}
        variant="danger"
        title={locale === 'id' ? 'Hapus / Nonaktifkan Resep BoM' : 'Delete / Deactivate BoM Recipe'}
        message={
          deleteTarget
            ? locale === 'id'
              ? `Apakah Anda yakin ingin menghapus atau menonaktifkan resep "${deleteTarget.name}" (${deleteTarget.code})?`
              : `Are you sure you want to delete or deactivate recipe "${deleteTarget.name}" (${deleteTarget.code})?`
            : ''
        }
        confirmLabel={locale === 'id' ? 'Ya, Hapus / Nonaktifkan' : 'Yes, Delete'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
      />

      {/* Modal: Create / Edit BoM */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <div className="modal-card" style={{ maxWidth: '880px', width: '100%', maxHeight: '90vh', overflowY: 'auto', margin: 'auto' }}>
          <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ fontSize: '18px', margin: 0 }}>
                {editingId ? (locale === 'id' ? 'Edit Resep / Bill of Material' : 'Edit Recipe / Bill of Material') : (locale === 'id' ? 'Buat Resep / Bill of Material Baru' : 'Create New Recipe / Bill of Material')}
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                {locale === 'id' ? "Konfigurasi takaran bahan baku, perhitungan HPP otomatis, dan alokasi biaya multi-output." : "Configure ingredient quantities, automatic COGS calculation, and multi-output cost allocation."}
              </p>
            </div>
            <button type="button" onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">
              ✕
            </button>
          </div>

          <form onSubmit={handleSaveBom} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {formError && (
              <div style={{ padding: '12px', borderRadius: '8px', backgroundColor: 'var(--color-danger-bg)', color: 'var(--color-danger-text)', fontSize: '13px', fontWeight: 600 }}>
                {formError}
              </div>
            )}

            {/* BoM Type Switcher */}
            <div className="grid-2" style={{ gap: '12px' }}>
              {[
                {
                  type: 'KIT' as const,
                  title: 'KiT (Phantom BoM — Menu Masakan Langsung)',
                  desc: (locale === 'id' ? 'Tidak menyimpan stok jadi. Saat menu dipesan & dimasak di KDS, sistem langsung memotong bahan baku mentah sesuai takaran.' : 'Holds no finished stock. When a menu item is ordered and cooked in the KDS, the system deducts raw materials per the recipe.'),
                },
                {
                  type: 'MANUFACTURE' as const,
                  title: (locale === 'id' ? 'Manufacture (Produksi WIP & Multi-Output)' : "Manufacture (WIP Production & Multi-Output)"),
                  desc: (locale === 'id' ? 'Memasak batch bahan setengah jadi (kuah, ungkep, potong ayam utuh jadi dada/paha/kaldu) dengan nomor Lot & tanggal expired otomatis.' : 'Cooks batches of semi-finished goods (broth, marinated, whole chicken cut into breast/thigh/stock) with automatic Lot numbers & expiry dates.'),
                },
              ].map((opt) => {
                const active = formData.bomType === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        bomType: opt.type,
                        outputs:
                          opt.type === 'MANUFACTURE' && prev.outputs.length === 0 && products[0]
                            ? [
                                {
                                  productId: products[0].id,
                                  targetQuantity: 1,
                                  uomId: products[0].baseUomId || '',
                                  costAllocationPercent: 100,
                                  isByProduct: false,
                                },
                              ]
                            : prev.outputs,
                      }))
                    }
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      textAlign: 'left',
                      cursor: 'pointer',
                      border: active ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                      backgroundColor: active ? 'var(--color-info-bg)' : 'var(--bg-subtle)',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '13px', color: active ? 'var(--brand-ocean)' : 'var(--text-main)' }}>
                      {opt.title}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>{opt.desc}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid-3" style={{ gap: '12px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">{locale === 'id' ? "Kode Resep *" : "Recipe Code *"}</label>
                <input
                  type="text"
                  className="form-input"
                  value={formData.code}
                  onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value }))}
                  required
                />
              </div>

              <div className="form-group" style={{ margin: 0, gridColumn: 'span 2' }}>
                <label className="form-label">{locale === 'id' ? "Nama Resep / BoM *" : "Recipe / BoM Name *"}</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? "Contoh: Resep Nasi Goreng Spesial / Dekonstruksi Ayam Utuh" : "Example: Special Fried Rice Recipe / Whole Chicken Deconstruction"}
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  required
                />
              </div>
            </div>

            {formData.bomType === 'KIT' ? (
              <div className="grid-2" style={{ gap: '12px', padding: '14px', borderRadius: '10px', backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">{locale === 'id' ? "Produk Menu Jadi (POS) *" : "Finished Menu Product (POS) *"}</label>
                  <select
                    className="form-select"
                    value={formData.productId}
                    onChange={(e) => {
                      const p = productMap.get(e.target.value);
                      setFormData((prev) => ({
                        ...prev,
                        productId: e.target.value,
                        name: prev.name || (p ? `Resep ${p.name}` : ''),
                      }));
                    }}
                    required
                  >
                    <option value="">{locale === 'id' ? "-- Pilih Produk Menu --" : "-- Select Menu Product --"}</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku}) - {formatCurrency(p.baseSellingPrice)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">{locale === 'id' ? "Hasil Porsi per Resep (Yield Quantity)" : "Portions per Recipe (Yield Quantity)"}</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    className="form-input"
                    value={formData.yieldQuantity}
                    onChange={(e) => setFormData((prev) => ({ ...prev, yieldQuantity: parseFloat(e.target.value) || 1 }))}
                  />
                </div>
              </div>
            ) : (
              <div style={{ padding: '14px', borderRadius: '10px', backgroundColor: 'var(--color-warning-bg)', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', marginBottom: formData.expenseOnCompletion ? 0 : '12px' }}>
                  <input
                    type="checkbox"
                    checked={formData.expenseOnCompletion}
                    onChange={(e) => setFormData((prev) => ({ ...prev, expenseOnCompletion: e.target.checked }))}
                    style={{ width: '16px', height: '16px' }}
                  />
                  <div>
                    <strong style={{ fontSize: '13px', color: 'var(--color-warning-text)' }}>
                      {locale === 'id' ? "Habis Pakai di Meja / Direct-to-Floor Expense (Contoh: Sambal Meja / Acar Gratis)" : "Table Consumable / Direct-to-Floor Expense (e.g. Table Sambal / Free Pickles)"}
                    </strong>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {locale === 'id' ? "Jika dicentang, saat produksi selesai bahan baku dipotong dan langsung dicatat sebagai beban dapur tanpa menambah stok jualan." : "If checked, when production completes the ingredients are deducted and recorded directly as a kitchen expense without adding sellable stock."}
                    </div>
                  </div>
                </label>

                {!formData.expenseOnCompletion && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <div>
                        <strong style={{ fontSize: '13px' }}>{locale === 'id' ? "Daftar Produk Hasil Produksi (Multi-Output)" : "Production Output Products (Multi-Output)"}</strong>
                        <span
                          className={`badge ${Math.abs(totalAllocationPercent - 100) <= 0.05 ? 'badge-success' : 'badge-danger'}`}
                          style={{ marginLeft: '8px', fontSize: '11px' }}
                        >
                          Total Alokasi Biaya: {totalAllocationPercent}% / 100%
                        </span>
                      </div>
                      <button type="button" onClick={handleAddOutput} className="btn btn-secondary btn-xs">
                        {locale === 'id' ? "+ Tambah Produk Output" : "+ Add Output Product"}
                      </button>
                    </div>

                    <table className="data-table" style={{ fontSize: '12px', backgroundColor: 'var(--bg-surface)' }}>
                      <thead>
                        <tr>
                          <th>{locale === 'id' ? 'Produk Output (WIP / Potongan)' : 'Output Product (WIP / Cuts)'}</th>
                          <th style={{ width: '110px' }}>{locale === 'id' ? 'Target Hasil' : 'Target Yield'}</th>
                          <th style={{ width: '110px' }}>{locale === 'id' ? 'Satuan' : 'Unit'}</th>
                          <th style={{ width: '120px' }}>{locale === 'id' ? 'Alokasi Biaya (%)' : 'Cost Allocation (%)'}</th>
                          <th style={{ width: '140px' }}>{locale === 'id' ? 'Estimasi HPP/Unit' : 'Est. COGS/Unit'}</th>
                          <th style={{ width: '50px' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {formData.outputs.map((out, idx) => {
                          const allocCost = liveBatchCost * (Number(out.costAllocationPercent || 0) / 100);
                          const unitEst = Number(out.targetQuantity) > 0 ? allocCost / Number(out.targetQuantity) : 0;
                          const outProd = productMap.get(out.productId);
                          const availableUoms = getAvailableUomsForProduct(outProd);
                          return (
                            <tr key={idx}>
                              <td>
                                <select
                                  className="form-select"
                                  value={out.productId}
                                  onChange={(e) => handleUpdateOutput(idx, 'productId', e.target.value)}
                                >
                                  {products.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name} ({p.sku})
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min="0.001"
                                  step="any"
                                  className="form-input"
                                  value={out.targetQuantity}
                                  onChange={(e) => handleUpdateOutput(idx, 'targetQuantity', parseFloat(e.target.value) || 0)}
                                />
                              </td>
                              <td>
                                {availableUoms.length > 1 ? (
                                  <select
                                    className="form-select"
                                    value={out.uomId || availableUoms[0]?.id || ''}
                                    onChange={(e) => handleUpdateOutput(idx, 'uomId', e.target.value)}
                                  >
                                    {availableUoms.map((u) => (
                                      <option key={u.id} value={u.id}>
                                        {u.code} {u.ratio !== 1 ? `(${u.ratio}x)` : '(Base)'}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="badge badge-subtle" style={{ fontSize: '11px', fontWeight: 600 }}>
                                    {availableUoms[0]?.code || outProd?.baseUom?.code || '-'}
                                  </span>
                                )}
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="any"
                                  className="form-input"
                                  value={out.costAllocationPercent}
                                  onChange={(e) =>
                                    handleUpdateOutput(idx, 'costAllocationPercent', parseFloat(e.target.value) || 0)
                                  }
                                />
                              </td>
                              <td>
                                <strong>{formatCurrency(unitEst)}</strong>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveOutput(idx)}
                                  className="btn btn-ghost btn-xs"
                                  style={{ color: 'var(--color-danger)' }}
                                >
                                  ✕
                                </button>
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

            {/* Raw Material Components */}
            <div style={{ padding: '14px', borderRadius: '10px', border: '1px solid var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div>
                  <strong style={{ fontSize: '14px' }}>{locale === 'id' ? "Komponen Bahan Baku (Input Resep)" : "Ingredient Components (Recipe Input)"}</strong>
                  <span style={{ fontSize: '12px', color: 'var(--brand-ocean)', fontWeight: 700, marginLeft: '12px' }}>
                    Estimasi Total Bahan per Batch: {formatCurrency(liveBatchCost)}
                  </span>
                </div>
                <button type="button" onClick={handleAddItem} className="btn btn-primary btn-xs">
                  {locale === 'id' ? "+ Tambah Bahan Baku" : "+ Add Ingredient"}
                </button>
              </div>

              <table className="data-table" style={{ fontSize: '12px' }}>
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Produk Bahan Baku' : 'Raw Material Product'}</th>
                    <th style={{ width: '120px' }}>{locale === 'id' ? 'Takaran / Qty' : 'Portion / Qty'}</th>
                    <th style={{ width: '120px' }}>{locale === 'id' ? 'Satuan' : 'Unit'}</th>
                    <th style={{ width: '150px' }}>{locale === 'id' ? 'Estimasi Biaya' : 'Est. Cost'}</th>
                    <th style={{ width: '160px' }}>{locale === 'id' ? 'Catatan' : 'Notes'}</th>
                    <th style={{ width: '50px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {formData.items.map((item, idx) => {
                    const p = productMap.get(item.productId);
                    const availableUoms = getAvailableUomsForProduct(p);
                    const activeUom = availableUoms.find((u) => u.id === item.uomId) || availableUoms[0];
                    const ratio = activeUom?.ratio || 1;
                    const estCost = Number(p?.basePurchasePrice || 0) * (Number(item.quantity || 0) * ratio);
                    return (
                      <tr key={idx}>
                        <td>
                          <select
                            className="form-select"
                            value={item.productId}
                            onChange={(e) => handleUpdateItem(idx, 'productId', e.target.value)}
                          >
                            {products.map((prod) => (
                              <option key={prod.id} value={prod.id}>
                                {prod.name} ({prod.sku})
                              </option>
                            ))}
                          </select>
                          {(p?.variants?.length ?? 0) > 0 && (
                            <select
                              className="form-select"
                              style={{ marginTop: '4px' }}
                              value={item.variantId || ''}
                              onChange={(e) => handleUpdateItem(idx, 'variantId', e.target.value)}
                              title={locale === 'id' ? 'Varian bahan' : 'Material variant'}
                            >
                              {p!.variants!.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {locale === 'id' ? 'Varian' : 'Variant'}: {v.name}{v.sku ? ` (${v.sku})` : ''}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0.0001"
                            step="any"
                            className="form-input"
                            value={item.quantity}
                            onChange={(e) => handleUpdateItem(idx, 'quantity', parseFloat(e.target.value) || 0)}
                          />
                        </td>
                        <td>
                          {availableUoms.length > 1 ? (
                            <select
                              className="form-select"
                              value={item.uomId || availableUoms[0]?.id || ''}
                              onChange={(e) => handleUpdateItem(idx, 'uomId', e.target.value)}
                            >
                              {availableUoms.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.code} {u.ratio !== 1 ? `(${u.ratio}x)` : '(Base)'}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="badge badge-subtle" style={{ fontSize: '11px', fontWeight: 600 }}>
                              {availableUoms[0]?.code || p?.baseUom?.code || '-'}
                            </span>
                          )}
                        </td>
                        <td>
                          <strong>{formatCurrency(estCost)}</strong>
                        </td>
                        <td>
                          <input
                            type="text"
                            className="form-input"
                            placeholder={locale === 'id' ? "Opsional..." : "Optional..."}
                            value={item.notes}
                            onChange={(e) => handleUpdateItem(idx, 'notes', e.target.value)}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="btn btn-ghost btn-xs"
                            style={{ color: 'var(--color-danger)' }}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button type="button" onClick={() => setModalOpen(false)} className="btn btn-secondary">
                {locale === 'id' ? "Batal" : "Cancel"}
              </button>
              <button type="submit" disabled={isSaving} className="btn btn-primary">
                {isSaving ? 'Menyimpan...' : editingId ? (locale === 'id' ? 'Simpan Perubahan Resep' : 'Save Recipe Changes') : (locale === 'id' ? 'Simpan Resep BoM' : 'Save BoM Recipe')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>
    </div>
  );
}

