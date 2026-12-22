'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { ActionMenu } from '@/components/common/ActionMenu';
import { useToast } from '@/lib/toast-context';
import { generateBarcode128Svg } from '@/lib/barcode-svg';
import { differsFromStandard, findStandardFactor, roundFactor, type UomStandardConversion } from '@/lib/uom-standard';

interface ProductItem {
  id: string;
  code: string;
  sku: string;
  name: string;
  barcode?: string;
  imageUrl?: string;
  description?: string;
  type: string;
  hasVariants?: boolean;
  variants?: any[];
  attributeLines?: any[];
  baseSellingPrice: number;
  basePurchasePrice: number;
  salesTaxIds?: string[];
  purchaseTaxIds?: string[];
  isLotTracked: boolean;
  isExpiryTracked?: boolean;
  canBeSold?: boolean;
  canBePurchased?: boolean;
  isAddon?: boolean;
  takeawayPackagingFee?: number;
  shelfLifeDays?: number | null;
  isSoldOut?: boolean;
  hasActiveKitBom?: boolean;
  availableStock?: number;
  quantityOnHand?: number;
  blockNegativeStock?: boolean | null;
  allocationPolicy?: 'FIFO' | 'FEFO' | 'LIFO' | null;
  isArchived: boolean;
  category?: { id: string; name: string };
  brand?: { id: string; name: string };
  baseUom?: { id: string; name: string; code: string };
  uomConversions?: Array<{
    id?: string;
    fromUomId: string;
    toUomId?: string;
    conversionRatio: number;
    fromUom?: { id: string; name: string; code: string };
    toUom?: { id: string; name: string; code: string };
  }>;
  comboItems?: Array<{
    id?: string;
    componentProductId: string;
    quantity: number;
    componentProduct?: {
      id: string;
      code: string;
      sku: string;
      name: string;
      baseSellingPrice: number;
      basePurchasePrice: number;
      baseUom?: { id: string; name: string; code: string };
    };
  }>;
}

interface TaxOption {
  id: string;
  code: string;
  name: string;
  rate: number;
  type: string;
  scope?: 'SALES' | 'PURCHASE' | 'BOTH';
  isDefault?: boolean;
}

interface CategoryOption {
  id: string;
  name: string;
  code: string;
}

interface BrandOption {
  id: string;
  name: string;
}

interface UomOption {
  id: string;
  name: string;
  code: string;
}

interface OutletOption {
  id: string;
  name: string;
  code: string;
  isDefault?: boolean;
}

interface WarehouseOption {
  id: string;
  name: string;
  code: string;
  isSalesWarehouse?: boolean;
  outletId?: string;
  outlet?: { id: string; name: string; code: string };
}

interface WarehouseOverrideFormItem {
  warehouseId: string;
  warehouseName: string;
  warehouseCode: string;
  outletId: string;
  outletName: string;
  isSalesWarehouse: boolean;
  sellingPrice: number | '';
  purchasePrice: number | '';
  minStock: number | '';
  maxStock: number | '';
  rackLocation: string;
}

interface WarehouseStockBreakdown {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  outletName: string;
  isDefault: boolean;
  isSalesWarehouse: boolean;
  qtyOnHand: number;
  qtyReserved: number;
  qtyAvailable: number;
  avgCost: number;
  totalValuation: number;
  lots: {
    lotId: string;
    lotNumber: string;
    expiryDate?: string;
    manufactureDate?: string;
    qtyOnHand: number;
    qtyReserved: number;
    qtyAvailable: number;
    avgCost: number;
  }[];
}

interface ProductWarehouseBreakdownResponse {
  product: {
    id: string;
    sku: string;
    code: string;
    name: string;
    barcode?: string;
    imageUrl?: string;
    categoryName: string;
    uomName: string;
    isLotTracked: boolean;
    isExpiryTracked: boolean;
    baseSellingPrice: number;
    basePurchasePrice: number;
  };
  totals: {
    qtyOnHand: number;
    qtyReserved: number;
    qtyAvailable: number;
    totalValuation: number;
  };
  warehouses: WarehouseStockBreakdown[];
}

interface OutletPriceFormItem {
  outletId: string;
  outletName: string;
  outletCode: string;
  sellingPrice: number | '';
  purchasePrice: number | '';
  valuationCost: number | '';
  taxRate: number | '';
  salesTaxIds?: string[] | null;
  purchaseTaxIds?: string[] | null;
  minStock: number | '';
  maxStock: number | '';
  isActive: boolean;
  isSoldOut?: boolean;
}

export interface ProductUomConversionFormItem {
  id?: string;
  fromUomId: string;
  toUomId?: string;
  conversionRatio: number | '';
  fromUomCode?: string;
  fromUomName?: string;
}

// Reusable Multi-Select Dropdown for Taxes (Selection Model with multiple values)
function MultiTaxSelectDropdown({
  label,
  icon,
  scope,
  taxes,
  selectedTaxIds,
  onChange,
  accentColor = 'var(--brand-ocean)',
  accentBg = 'var(--color-info-bg)',
  placeholder,
  helperText,
}: {
  label?: string;
  icon?: string;
  scope: 'SALES' | 'PURCHASE' | 'BOTH';
  taxes: TaxOption[];
  selectedTaxIds: string[];
  onChange: (ids: string[]) => void;
  accentColor?: string;
  accentBg?: string;
  placeholder?: string;
  helperText?: string;
}) {
  const { locale } = useI18n();
  const defaultPlaceholder = locale === 'id' ? 'Pilih Pajak (bisa pilih > 1)...' : 'Select Taxes (can select > 1)...';
  const effectivePlaceholder = placeholder || defaultPlaceholder;
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const availableTaxes = taxes.filter(
    (t) => !t.scope || t.scope === scope || t.scope === 'BOTH' || scope === 'BOTH'
  );

  const filteredTaxes = availableTaxes.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.code.toLowerCase().includes(search.toLowerCase())
  );

  const selectedTaxObjects = availableTaxes.filter((t) => selectedTaxIds.includes(t.id));
  const totalTaxRate = selectedTaxObjects.reduce((sum, t) => sum + (t.rate || 0), 0);

  const toggleTax = (taxId: string) => {
    if (selectedTaxIds.includes(taxId)) {
      onChange(selectedTaxIds.filter((id) => id !== taxId));
    } else {
      onChange([...selectedTaxIds, taxId]);
    }
  };

  const selectAll = () => {
    onChange(availableTaxes.map((t) => t.id));
  };

  const clearAll = () => {
    onChange([]);
  };

  return (
    <div style={{ position: 'relative', width: '100%' }} ref={dropdownRef}>
      {label && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
          <label className="form-label" style={{ margin: 0, fontWeight: 700, fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            {icon && <span>{icon}</span>} {label}
          </label>
          <span style={{ fontSize: '11px', color: accentColor, fontWeight: 700 }}>
            {selectedTaxIds.length > 0 ? (locale === 'id' ? `${selectedTaxIds.length} dipilih (Total ${totalTaxRate}%)` : `${selectedTaxIds.length} selected (Total ${totalTaxRate}%)`) : (locale === 'id' ? '0 dipilih' : '0 selected')}
          </span>
        </div>
      )}
      {helperText && (
        <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '0 0 8px 0' }}>
          {helperText}
        </p>
      )}

      {/* Selection Box / Input Trigger */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        style={{
          minHeight: '40px',
          padding: '6px 10px',
          borderRadius: '8px',
          border: isOpen ? `2px solid ${accentColor}` : '1px solid var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
          transition: 'all 0.15s ease',
          boxShadow: isOpen ? `0 0 0 3px ${accentBg}` : 'none',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', flex: 1, alignItems: 'center' }}>
          {selectedTaxObjects.length === 0 ? (
            <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{effectivePlaceholder}</span>
          ) : (
            selectedTaxObjects.map((tax) => (
              <span
                key={tax.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontWeight: 600,
                  backgroundColor: accentBg,
                  color: accentColor,
                  border: `1px solid ${accentColor}40`,
                }}
              >
                <span>{tax.name}</span>
                <span style={{ fontSize: '10px', opacity: 0.85 }}>({tax.rate}%)</span>
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleTax(tax.id);
                  }}
                  title={locale === 'id' ? 'Hapus pajak ini' : 'Remove tax'}
                  style={{
                    cursor: 'pointer',
                    fontWeight: 700,
                    marginLeft: '2px',
                    padding: '0 2px',
                    borderRadius: '3px',
                  }}
                >
                  ✕
                </span>
              </span>
            ))
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)', fontSize: '11px', flexShrink: 0 }}>
          {selectedTaxIds.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                clearAll();
              }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                fontSize: '11px',
                padding: '2px 4px',
                fontWeight: 600,
              }}
              title={locale === 'id' ? 'Hapus semua pilihan pajak' : 'Clear all taxes'}
            >
              {locale === 'id' ? 'Hapus' : 'Clear'}
            </button>
          )}
          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{isOpen ? '▲' : '▼'}</span>
        </div>
      </div>

      {/* Multi-Select Dropdown Popup */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 100,
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '10px',
            border: '1px solid var(--border-subtle)',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            overflow: 'hidden',
          }}
        >
          {/* Search bar & quick action buttons */}
          <div
            style={{
              padding: '8px 10px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            {availableTaxes.length > 3 ? (
              <input
                type="text"
                placeholder={locale === 'id' ? 'Cari jenis pajak...' : 'Search tax types...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                className="form-input"
                style={{ padding: '3px 8px', fontSize: '11px', height: '26px', flex: 1 }}
              />
            ) : (
              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>
                {locale === 'id' ? 'Pilih satu atau beberapa pajak:' : 'Select one or more taxes:'}
              </span>
            )}
            <div style={{ display: 'flex', gap: '6px', marginLeft: 'auto' }}>
              <button
                type="button"
                onClick={selectAll}
                className="btn btn-ghost btn-xs"
                style={{ fontSize: '10px', padding: '2px 6px', color: accentColor, fontWeight: 700 }}
              >
                {locale === 'id' ? 'Pilih Semua' : 'Select All'}
              </button>
              <button
                type="button"
                onClick={clearAll}
                className="btn btn-ghost btn-xs"
                style={{ fontSize: '10px', padding: '2px 6px', color: 'var(--text-muted)' }}
              >
                Reset
              </button>
            </div>
          </div>

          {/* Tax items checklist */}
          <div style={{ maxHeight: '200px', overflowY: 'auto', padding: '4px' }}>
            {filteredTaxes.length === 0 ? (
              <div style={{ padding: '12px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? 'Tidak ada opsi pajak yang cocok' : 'No matching tax options found'}
              </div>
            ) : (
              filteredTaxes.map((tax) => {
                const isSelected = selectedTaxIds.includes(tax.id);
                return (
                  <div
                    key={tax.id}
                    onClick={() => toggleTax(tax.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '7px 10px',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      backgroundColor: isSelected ? accentBg : 'transparent',
                      transition: 'background-color 0.1s ease',
                      marginBottom: '2px',
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--bg-subtle)';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}} // handled by row onClick
                        style={{ accentColor, width: '15px', height: '15px', cursor: 'pointer' }}
                      />
                      <div>
                        <div style={{ fontSize: '12px', fontWeight: isSelected ? 700 : 500, color: 'var(--text-main)' }}>
                          {tax.name}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                          Kode: {tax.code} {tax.scope ? `• Cakupan: ${tax.scope}` : ''}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '4px',
                        backgroundColor: isSelected ? accentColor : 'var(--bg-subtle)',
                        color: isSelected ? '#ffffff' : 'var(--text-main)',
                      }}
                    >
                      {tax.rate}%
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ComboProductSearchPicker({
  products,
  editingId,
  selectedComponentIds,
  onSelectProduct,
  currencyLocale,
  t,
}: {
  products: ProductItem[];
  editingId: string | null;
  selectedComponentIds: string[];
  onSelectProduct: (productId: string) => void;
  currencyLocale: string;
  t: (key: any) => string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const availableProducts = products.filter(
    (prod) =>
      prod.type !== 'COMBO' &&
      prod.id !== editingId &&
      !selectedComponentIds.includes(prod.id)
  );

  const filteredProducts = availableProducts.filter((prod) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      prod.name.toLowerCase().includes(q) ||
      (prod.sku && prod.sku.toLowerCase().includes(q)) ||
      (prod.barcode && prod.barcode.toLowerCase().includes(q)) ||
      (prod.category?.name && prod.category.name.toLowerCase().includes(q))
    );
  });

  const handleSelect = (prodId: string) => {
    onSelectProduct(prodId);
    setSearch('');
    setIsOpen(false);
  };

  return (
    <div style={{ position: 'relative', width: '100%', maxWidth: '380px' }} ref={dropdownRef}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          backgroundColor: 'var(--bg-surface)',
          border: isOpen ? '2px solid #9333EA' : '1px solid var(--border-subtle)',
          borderRadius: '8px',
          padding: '6px 10px',
          boxShadow: isOpen ? '0 0 0 3px rgba(147, 51, 234, 0.15)' : 'none',
          transition: 'all 0.15s ease',
        }}
      >
        <input
          ref={inputRef}
          type="text"
          placeholder={t('product.searchComponentPlaceholder')}
          value={search}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setSearch(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setIsOpen(false);
            if (e.key === 'Enter' && filteredProducts.length > 0 && filteredProducts[0]) {
              e.preventDefault();
              handleSelect(filteredProducts[0].id);
            }
          }}
          style={{
            border: 'none',
            background: 'transparent',
            outline: 'none',
            width: '100%',
            fontSize: '12px',
            color: 'var(--text-main)',
          }}
        />
        {search && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              inputRef.current?.focus();
            }}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              padding: '0 4px',
              fontSize: '12px',
            }}
          >
            ✕
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setIsOpen(!isOpen);
            if (!isOpen) inputRef.current?.focus();
          }}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--text-muted)',
            fontSize: '10px',
            padding: '2px',
            marginLeft: '4px',
          }}
        >
          {isOpen ? '▲' : '▼'}
        </button>
      </div>

      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 120,
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '10px',
            border: '1px solid var(--border-subtle)',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.25), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            maxHeight: '260px',
            overflowY: 'auto',
            padding: '4px',
          }}
        >
          {availableProducts.length === 0 ? (
            <div style={{ padding: '12px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
              {t('product.noAvailableComponents')}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div style={{ padding: '12px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
              {t('product.searchNoResults')}
            </div>
          ) : (
            filteredProducts.map((prod) => (
              <div
                key={prod.id}
                onClick={() => handleSelect(prod.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  transition: 'background-color 0.1s ease',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'rgba(147, 51, 234, 0.08)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '4px',
                      backgroundColor: 'var(--bg-subtle)',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: '14px',
                      flexShrink: 0,
                    }}
                  >
                    {prod.imageUrl ? (
                      <img src={prod.imageUrl} alt={prod.name} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '4px' }} />
                    ) : (
                      '📦'
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {prod.name}
                    </div>
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'flex', gap: '6px' }}>
                      <span>SKU: {prod.sku}</span>
                      {prod.barcode && <span>• {prod.barcode}</span>}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: '10px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                    Rp {prod.baseSellingPrice.toLocaleString(currencyLocale)}
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    {prod.baseUom?.code || prod.baseUom?.name || 'pcs'}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default function ProductsPage() {
  const { t, locale } = useI18n();

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);

  // Metadata dropdowns
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [uoms, setUoms] = useState<UomOption[]>([]);
  const [uomStandards, setUomStandards] = useState<UomStandardConversion[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [taxes, setTaxes] = useState<TaxOption[]>([]);

  // Selected Outlet Tab for modal
  const [selectedOutletTabId, setSelectedOutletTabId] = useState<string>('');
  const [activeModalTab, setActiveModalTab] = useState<'master' | 'outlets' | 'variants'>('master');
  const [attributes, setAttributes] = useState<any[]>([]);

  // Modal State: Valuation Adjustment (per outlet)
  const [valAdjustModalOpen, setValAdjustModalOpen] = useState(false);
  const [valAdjustOutletId, setValAdjustOutletId] = useState<string>('');
  const [valAdjustCost, setValAdjustCost] = useState<number>(0);
  const [valAdjustReason, setValAdjustReason] = useState<string>('');
  const [isAdjustingVal, setIsAdjustingVal] = useState(false);

  // Modal State: Stock Distribution Breakdown per Warehouse
  const [stockModalProductId, setStockModalProductId] = useState<string | null>(null);
  const [stockBreakdownData, setStockBreakdownData] = useState<ProductWarehouseBreakdownResponse | null>(null);
  const [stockBreakdownLoading, setStockBreakdownLoading] = useState(false);

  // Modal State: Barcode & Price Tag Label Printing
  const [isBarcodeLabelModalOpen, setIsBarcodeLabelModalOpen] = useState(false);
  const [selectedProductForLabel, setSelectedProductForLabel] = useState<ProductItem | null>(null);
  const [labelType, setLabelType] = useState<'barcode_thermal' | 'shelf_price_tag'>('barcode_thermal');
  const [labelCopies, setLabelCopies] = useState<number>(1);
  const [selectedVariantIdForLabel, setSelectedVariantIdForLabel] = useState<string>('all');
  const [stockModalOnlyWithStock, setStockModalOnlyWithStock] = useState(true);

  const openStockModal = async (productId: string) => {
    setStockModalProductId(productId);
    setStockBreakdownLoading(true);
    setStockModalOnlyWithStock(true);
    try {
      const res = await api.get<ProductWarehouseBreakdownResponse>(`/inventory/products/${productId}/warehouses-stock`);
      setStockBreakdownData(res);
    } catch (err: any) {
      console.warn('Could not load warehouse stock breakdown:', err);
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat sebaran stok gudang' : 'Failed to load warehouse stock distribution'));
    } finally {
      setStockBreakdownLoading(false);
    }
  };

  // Modal State: Create / Edit Product
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<{
    code: string;
    sku: string;
    name: string;
    barcode: string;
    imageUrl: string;
    description: string;
    categoryId: string;
    brandId: string;
    baseUomId: string;
    type: 'STORABLE' | 'CONSUMABLE' | 'SERVICE' | 'COMBO';
    baseSellingPrice: number | '';
    basePurchasePrice: number | '';
    salesTaxIds: string[];
    purchaseTaxIds: string[];
    isLotTracked: boolean;
    isExpiryTracked: boolean;
    canBeSold: boolean;
    canBePurchased: boolean;
    isAddon: boolean;
    takeawayPackagingFee: number | '';
    shelfLifeDays: number | '';
    isActive: boolean;
    negativeStockMode: 'INHERIT' | 'ALLOW' | 'BLOCK';
    allocationPolicy: string;
    hasVariants: boolean;
    attributeLines: Array<{
      attributeId: string;
      values: Array<{ attributeValueId: string; priceExtra: number }>;
    }>;
    outletPrices: OutletPriceFormItem[];
    warehouseOverrides: WarehouseOverrideFormItem[];
    uomConversions: ProductUomConversionFormItem[];
    comboItems: Array<{ componentProductId: string; quantity: number }>;
  }>({
    code: '',
    sku: '',
    name: '',
    barcode: '',
    imageUrl: '',
    description: '',
    categoryId: '',
    brandId: '',
    baseUomId: '',
    type: 'STORABLE',
    baseSellingPrice: 0,
    basePurchasePrice: 0,
    salesTaxIds: [],
    purchaseTaxIds: [],
    isLotTracked: false,
    isExpiryTracked: false,
    canBeSold: true,
    canBePurchased: true,
    isAddon: false,
    takeawayPackagingFee: 0,
    shelfLifeDays: '',
    isActive: true,
    negativeStockMode: 'INHERIT',
    allocationPolicy: '',
    hasVariants: false,
    attributeLines: [],
    outletPrices: [],
    warehouseOverrides: [],
    uomConversions: [],
    comboItems: [],
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Quick Modal States for Category, Brand, UoM
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatForm, setQuickCatForm] = useState({ code: '', name: '' });
  const [quickBrandOpen, setQuickBrandOpen] = useState(false);
  const [quickBrandForm, setQuickBrandForm] = useState({ code: '', name: '' });
  const [quickUomOpen, setQuickUomOpen] = useState(false);
  const [quickUomForm, setQuickUomForm] = useState({ code: '', name: '', symbol: '' });

  // Modal State: Import Products
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { showToast } = useToast();

  const showNotification = (type: 'success' | 'error', message: string) => {
    showToast(type, message);
  };

  // Load Metadata
  useEffect(() => {
    async function loadMeta() {
      try {
        const [catRes, brandRes, uomRes, whRes, outletRes, taxRes, attrRes] = await Promise.all([
          api.get<CategoryOption[]>('/catalog/categories'),
          api.get<BrandOption[]>('/catalog/brands'),
          api.get<UomOption[]>('/catalog/uoms'),
          api.get<WarehouseOption[]>('/company/warehouses'),
          api.get<OutletOption[]>('/company/outlets'),
          api.get<TaxOption[]>('/company/taxes'),
          api.get<any[]>('/catalog/attributes'),
        ]);
        setCategories(catRes || []);
        setBrands(brandRes || []);
        setUoms(uomRes || []);
        setWarehouses(whRes || []);
        setOutlets(outletRes || []);
        setTaxes(taxRes || []);
        setAttributes(attrRes || []);
        // Faktor konversi standar master Satuan (acuan isi otomatis rasio & peringatan); tidak wajib ada
        const stdRes = await api.get<UomStandardConversion[]>('/catalog/uom-standard-conversions').catch(() => []);
        setUomStandards(Array.isArray(stdRes) ? stdRes : []);
      } catch (err) {
        console.warn('Could not load metadata:', err);
      }
    }
    loadMeta();
  }, []);

  // Load Products
  const loadProducts = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (search) params.append('search', search);
      if (selectedCategory) params.append('categoryId', selectedCategory);
      if (selectedBrand) params.append('brandId', selectedBrand);
      if (includeArchived) params.append('includeArchived', 'true');

      const res = await api.get<{ items: ProductItem[]; total: number }>(`/catalog/products?${params.toString()}`);
      setProducts(res.items || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      showNotification('error', err.message || 'Failed to load products');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, [page, limit, search, selectedCategory, selectedBrand, includeArchived]);

  useEffect(() => {
    const handleOutletChanged = () => {
      loadProducts();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  // Quick Master Creation Handlers
  const handleCreateQuickCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCatForm.name.trim() || !quickCatForm.code.trim()) return;
    try {
      const res = await api.post<any>('/catalog/categories', {
        code: quickCatForm.code.trim().toUpperCase(),
        name: quickCatForm.name.trim(),
      });
      const updated = await api.get<CategoryOption[]>('/catalog/categories');
      setCategories(updated || []);
      if (res?.id) setFormData((prev) => ({ ...prev, categoryId: res.id }));
      setQuickCatOpen(false);
      setQuickCatForm({ code: '', name: '' });
      showNotification('success', (locale === 'id' ? `Kategori "${quickCatForm.name}" berhasil dibuat` : `Category "${quickCatForm.name}" created successfully`));
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal membuat kategori' : 'Failed to create category'));
    }
  };

  const handleCreateQuickBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickBrandForm.name.trim() || !quickBrandForm.code.trim()) return;
    try {
      const res = await api.post<any>('/catalog/brands', {
        code: quickBrandForm.code.trim().toUpperCase(),
        name: quickBrandForm.name.trim(),
      });
      const updated = await api.get<BrandOption[]>('/catalog/brands');
      setBrands(updated || []);
      if (res?.id) setFormData((prev) => ({ ...prev, brandId: res.id }));
      setQuickBrandOpen(false);
      setQuickBrandForm({ code: '', name: '' });
      showNotification('success', (locale === 'id' ? `Brand "${quickBrandForm.name}" berhasil dibuat` : `Brand "${quickBrandForm.name}" created successfully`));
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal membuat brand' : 'Failed to create brand'));
    }
  };

  const handleCreateQuickUom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickUomForm.name.trim() || !quickUomForm.code.trim()) return;
    try {
      const res = await api.post<any>('/catalog/uoms', {
        code: quickUomForm.code.trim().toUpperCase(),
        name: quickUomForm.name.trim(),
        symbol: quickUomForm.symbol.trim() || quickUomForm.code.trim().toLowerCase(),
      });
      const updated = await api.get<UomOption[]>('/catalog/uoms');
      setUoms(updated || []);
      if (res?.id) setFormData((prev) => ({ ...prev, baseUomId: res.id }));
      setQuickUomOpen(false);
      setQuickUomForm({ code: '', name: '', symbol: '' });
      showNotification('success', (locale === 'id' ? `Satuan "${quickUomForm.name}" berhasil dibuat` : `Unit "${quickUomForm.name}" created successfully`));
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal membuat satuan' : 'Failed to create unit'));
    }
  };

  // Combo Component Helper Handlers
  const addComponentToCombo = (componentProductId: string) => {
    if (!componentProductId) return;
    if (formData.comboItems.some((ci) => ci.componentProductId === componentProductId)) {
      showNotification('error', (locale === 'id' ? 'Produk ini sudah ada di dalam daftar komponen bundling' : 'This product is already in the bundle component list'));
      return;
    }
    setFormData((prev) => ({
      ...prev,
      comboItems: [...prev.comboItems, { componentProductId, quantity: 1 }],
    }));
  };

  const removeComponentFromCombo = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      comboItems: prev.comboItems.filter((_, i) => i !== index),
    }));
  };

  const updateComponentQty = (index: number, quantity: number) => {
    setFormData((prev) => ({
      ...prev,
      comboItems: prev.comboItems.map((item, i) =>
        i === index ? { componentProductId: item.componentProductId, quantity: Math.max(0.001, quantity) } : item,
      ),
    }));
  };

  // Live Proportional Percentage Allocation Breakdown
  const comboBreakdown = React.useMemo(() => {
    if (formData.type !== 'COMBO' || !formData.comboItems || formData.comboItems.length === 0) {
      return { items: [], totalNormalPrice: 0, packagePrice: 0, packageDiscount: 0, packageDiscountPercent: 0, totalEstimatedCost: 0 };
    }

    const items = formData.comboItems.map((ci) => {
      const p = products.find((prod) => prod.id === ci.componentProductId);
      const unitPrice = p?.baseSellingPrice || 0;
      const unitCost = p?.basePurchasePrice || 0;
      const normalTotal = unitPrice * ci.quantity;
      const totalCost = unitCost * ci.quantity;
      return {
        productId: ci.componentProductId,
        product: p,
        quantity: ci.quantity,
        unitPrice,
        unitCost,
        normalTotal,
        totalCost,
      };
    });

    const totalNormalPrice = items.reduce((sum, it) => sum + it.normalTotal, 0);
    const totalEstimatedCost = items.reduce((sum, it) => sum + it.totalCost, 0);
    const packagePrice = Number(formData.baseSellingPrice) || 0;
    const packageDiscount = Math.max(0, totalNormalPrice - packagePrice);
    const packageDiscountPercent = totalNormalPrice > 0 ? (packageDiscount / totalNormalPrice) * 100 : 0;

    const itemsWithProportions = items.map((it) => {
      const weight = totalNormalPrice > 0 ? it.normalTotal / totalNormalPrice : 0;
      const allocatedPackageValue = packagePrice * weight;
      return {
        ...it,
        weightPercent: weight * 100,
        allocatedPackageValue,
      };
    });

    return {
      items: itemsWithProportions,
      totalNormalPrice,
      totalEstimatedCost,
      packagePrice,
      packageDiscount,
      packageDiscountPercent,
    };
  }, [formData.type, formData.comboItems, formData.baseSellingPrice, products]);

  // Client-side Cartesian Matrix combinations computation
  const matrixCombinations = React.useMemo(() => {
    if (!formData.hasVariants || !formData.attributeLines || formData.attributeLines.length === 0) return [];

    const validLines = formData.attributeLines
      .map((line) => {
        const attr = attributes.find((a) => a.id === line.attributeId);
        if (!attr) return null;
        const selectedVals = line.values
          .map((lv) => {
            const valObj = attr.values?.find((v: any) => v.id === lv.attributeValueId);
            return valObj ? { ...valObj, priceExtra: Number(lv.priceExtra) || 0 } : null;
          })
          .filter(Boolean);
        if (selectedVals.length === 0) return null;
        return { attribute: attr, values: selectedVals };
      })
      .filter(Boolean) as Array<{ attribute: any; values: any[] }>;

    if (validLines.length === 0) return [];

    let combinations: Array<Array<{ attrName: string; valName: string; valCode: string; colorHex?: string; priceExtra: number }>> = [[]];

    for (const line of validLines) {
      const next: typeof combinations = [];
      for (const current of combinations) {
        for (const val of line.values) {
          next.push([
            ...current,
            {
              attrName: line.attribute.name,
              valName: val.name,
              valCode: val.code || val.name,
              colorHex: val.colorHex,
              priceExtra: val.priceExtra || 0,
            },
          ]);
        }
      }
      combinations = next;
    }

    const basePrice = Number(formData.baseSellingPrice) || 0;
    const baseSku = formData.sku.trim() || 'SKU';
    const baseBarcode = formData.barcode.trim();

    return combinations.map((comb) => {
      const totalExtra = comb.reduce((acc, it) => acc + (it.priceExtra || 0), 0);
      const finalPrice = Math.max(0, basePrice + totalExtra);
      const skuSuffix = comb.map((it) => it.valCode.toUpperCase().replace(/\s+/g, '_')).join('-');
      const fullSku = `${baseSku}-${skuSuffix}`;
      const fullBarcode = baseBarcode ? `${baseBarcode}-${skuSuffix}` : fullSku;
      const displayName = `${formData.name || 'Produk'} (${comb.map((it) => `${it.attrName}: ${it.valName}`).join(', ')})`;
      return {
        comb,
        sku: fullSku,
        barcode: fullBarcode,
        displayName,
        totalExtra,
        finalPrice,
      };
    });
  }, [formData.hasVariants, formData.attributeLines, formData.baseSellingPrice, formData.sku, formData.barcode, formData.name, attributes]);

  const handleAddAttributeLine = () => {
    const usedAttrIds = formData.attributeLines.map((al) => al.attributeId);
    const availableAttr = attributes.find((a) => !usedAttrIds.includes(a.id));
    if (!availableAttr) {
      showNotification('error', (locale === 'id' ? 'Semua dimensi master atribut sudah ditambahkan ke produk ini' : 'All master attribute dimensions have already been added to this product'));
      return;
    }
    setFormData((prev) => ({
      ...prev,
      attributeLines: [
        ...prev.attributeLines,
        {
          attributeId: availableAttr.id,
          values: [],
        },
      ],
    }));
  };

  const handleRemoveAttributeLine = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      attributeLines: prev.attributeLines.filter((_, idx) => idx !== index),
    }));
  };

  const handleToggleAttributeValue = (lineIndex: number, valId: string) => {
    setFormData((prev) => {
      const nextLines = [...prev.attributeLines];
      const targetLine = nextLines[lineIndex];
      if (!targetLine) return prev;
      const exists = targetLine.values.some((v) => v.attributeValueId === valId);
      let updatedValues: Array<{ attributeValueId: string; priceExtra: number }>;
      if (exists) {
        updatedValues = targetLine.values.filter((v) => v.attributeValueId !== valId);
      } else {
        updatedValues = [...targetLine.values, { attributeValueId: valId, priceExtra: 0 }];
      }
      nextLines[lineIndex] = { ...targetLine, values: updatedValues };
      return { ...prev, attributeLines: nextLines };
    });
  };

  const handleUpdateValuePriceExtra = (lineIndex: number, valId: string, priceExtra: number | '') => {
    setFormData((prev) => {
      const nextLines = [...prev.attributeLines];
      const targetLine = nextLines[lineIndex];
      if (!targetLine) return prev;
      const numPrice = priceExtra === '' ? 0 : Number(priceExtra);
      const updatedValues = targetLine.values.map((v) =>
        v.attributeValueId === valId ? { ...v, priceExtra: numPrice } : v
      );
      nextLines[lineIndex] = { ...targetLine, values: updatedValues };
      return { ...prev, attributeLines: nextLines };
    });
  };

  // List of display outlets
  const displayOutlets: OutletOption[] = outlets.length > 0
    ? outlets
    : warehouses.length > 0
    ? Array.from(
        new Map(
          warehouses.map((w) => [
            w.outlet?.id || (w as any).outletId || 'default-outlet',
            {
              id: w.outlet?.id || (w as any).outletId || 'default-outlet',
              name: w.outlet?.name || w.name || 'Outlet Utama',
              code: w.outlet?.code || w.code || 'MAIN',
              isDefault: true,
            },
          ]),
        ).values(),
      )
    : [
        {
          id: 'default-outlet',
          name: 'Outlet Utama',
          code: 'MAIN',
          isDefault: true,
        },
      ];

  // UOM Conversion Helper Handlers
  const handleAddUomConversion = () => {
    const remainingUoms = uoms.filter(
      (u) =>
        u.id !== formData.baseUomId &&
        !formData.uomConversions.some((c) => c.fromUomId === u.id),
    );
    const defaultFromUom = remainingUoms[0] || uoms.find((u) => u.id !== formData.baseUomId);
    if (!defaultFromUom) {
      showNotification('error', (locale === 'id' ? 'Semua master satuan sudah ditambahkan sebagai konversi' : 'All master units have already been added as conversions'));
      return;
    }
    setFormData((prev) => ({
      ...prev,
      uomConversions: [
        ...prev.uomConversions,
        {
          fromUomId: defaultFromUom.id,
          toUomId: prev.baseUomId,
          // Isi otomatis dari konversi standar master Satuan bila ada (mis. KG -> GRAM = 1000)
          conversionRatio: findStandardFactor(uomStandards, defaultFromUom.id, prev.baseUomId) ?? 1,
          fromUomCode: defaultFromUom.code,
          fromUomName: defaultFromUom.name,
        },
      ],
    }));
  };

  const handleUpdateUomConversion = (index: number, field: 'fromUomId' | 'conversionRatio', value: any) => {
    setFormData((prev) => {
      const nextList = [...prev.uomConversions];
      const current = nextList[index];
      if (!current) return prev;
      const target: ProductUomConversionFormItem = {
        id: current.id,
        fromUomId: current.fromUomId,
        toUomId: current.toUomId,
        conversionRatio: current.conversionRatio,
        fromUomCode: current.fromUomCode,
        fromUomName: current.fromUomName,
      };
      if (field === 'fromUomId') {
        const found = uoms.find((u) => u.id === value);
        target.fromUomId = value || '';
        target.fromUomCode = found?.code;
        target.fromUomName = found?.name;
        // Ganti satuan -> isi otomatis rasio dari konversi standar bila ada (tetap bisa diubah manual)
        const std = findStandardFactor(uomStandards, target.fromUomId, prev.baseUomId);
        if (std !== null) target.conversionRatio = std;
      } else if (field === 'conversionRatio') {
        target.conversionRatio = value === '' ? ('' as any) : Math.max(0.0001, Number(value));
      }
      nextList[index] = target;
      return { ...prev, uomConversions: nextList };
    });
  };

  const handleRemoveUomConversion = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      uomConversions: prev.uomConversions.filter((_, i) => i !== index),
    }));
  };

  // Open Create Modal
  const openCreateModal = () => {
    setEditingId(null);
    setActiveModalTab('master');
    const initialOverrides: WarehouseOverrideFormItem[] = warehouses.map((w) => ({
      warehouseId: w.id,
      warehouseName: w.name,
      warehouseCode: w.code,
      outletId: w.outlet?.id || (w as any).outletId || displayOutlets[0]?.id || 'default-outlet',
      outletName: w.outlet?.name || 'Utama',
      isSalesWarehouse: w.isSalesWarehouse ?? true,
      sellingPrice: '',
      purchasePrice: '',
      minStock: '',
      maxStock: '',
      rackLocation: '',
    }));

    const firstOutletId = displayOutlets.find((o) => o.isDefault)?.id || displayOutlets[0]?.id || '';
    setSelectedOutletTabId(firstOutletId);

    const initialOutletPrices: OutletPriceFormItem[] = displayOutlets.map((ot) => ({
      outletId: ot.id,
      outletName: ot.name,
      outletCode: ot.code,
      sellingPrice: '',
      purchasePrice: '',
      valuationCost: '',
      taxRate: '',
      salesTaxIds: null,
      purchaseTaxIds: null,
      minStock: '',
      maxStock: '',
      isActive: true,
      isSoldOut: false,
    }));

    setFormData({
      code: `PRD-${Date.now().toString().slice(-6)}`,
      sku: '',
      name: '',
      barcode: '',
      imageUrl: '',
      description: '',
      categoryId: '',
      brandId: '',
      baseUomId: '',
      type: 'STORABLE',
      baseSellingPrice: 0,
      basePurchasePrice: 0,
      salesTaxIds: [],
      purchaseTaxIds: [],
      isLotTracked: false,
      isExpiryTracked: false,
      canBeSold: true,
      canBePurchased: true,
      isAddon: false,
      takeawayPackagingFee: 0,
      shelfLifeDays: '',
      isActive: true,
      negativeStockMode: 'INHERIT',
      allocationPolicy: '',
      hasVariants: false,
      attributeLines: [],
      outletPrices: initialOutletPrices,
      warehouseOverrides: initialOverrides,
      uomConversions: [],
      comboItems: [],
    });
    setFormError(null);
    setModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = async (p: ProductItem) => {
    setEditingId(p.id);
    setActiveModalTab('master');
    setFormError(null);

    let mode: 'INHERIT' | 'ALLOW' | 'BLOCK' = 'INHERIT';
    if (p.blockNegativeStock === false) mode = 'ALLOW';
    else if (p.blockNegativeStock === true) mode = 'BLOCK';

    const initialOverrides: WarehouseOverrideFormItem[] = warehouses.map((w) => ({
      warehouseId: w.id,
      warehouseName: w.name,
      warehouseCode: w.code,
      outletId: w.outlet?.id || (w as any).outletId || displayOutlets[0]?.id || 'default-outlet',
      outletName: w.outlet?.name || 'Utama',
      isSalesWarehouse: w.isSalesWarehouse ?? true,
      sellingPrice: '',
      purchasePrice: '',
      minStock: '',
      maxStock: '',
      rackLocation: '',
    }));

    const firstOutletId = displayOutlets.find((o) => o.isDefault)?.id || displayOutlets[0]?.id || '';
    setSelectedOutletTabId(firstOutletId);

    const initialOutletPrices: OutletPriceFormItem[] = displayOutlets.map((ot) => ({
      outletId: ot.id,
      outletName: ot.name,
      outletCode: ot.code,
      sellingPrice: '',
      purchasePrice: '',
      valuationCost: '',
      taxRate: '',
      salesTaxIds: null,
      purchaseTaxIds: null,
      minStock: '',
      maxStock: '',
      isActive: true,
      isSoldOut: false,
    }));

    const initialConversions: ProductUomConversionFormItem[] = (p.uomConversions || []).map((c) => ({
      id: c.id,
      fromUomId: c.fromUomId,
      toUomId: c.toUomId || p.baseUom?.id,
      conversionRatio: c.conversionRatio,
      fromUomCode: c.fromUom?.code,
      fromUomName: c.fromUom?.name,
    }));

    setFormData({
      code: p.code,
      sku: p.sku,
      name: p.name,
      barcode: p.barcode || '',
      imageUrl: p.imageUrl || '',
      description: p.description || '',
      categoryId: p.category?.id || '',
      brandId: p.brand?.id || '',
      baseUomId: p.baseUom?.id || '',
      type: (p.type as any) || 'STORABLE',
      baseSellingPrice: p.baseSellingPrice,
      basePurchasePrice: p.basePurchasePrice,
      salesTaxIds: Array.isArray(p.salesTaxIds) ? p.salesTaxIds : [],
      purchaseTaxIds: Array.isArray(p.purchaseTaxIds) ? p.purchaseTaxIds : [],
      isLotTracked: p.isLotTracked,
      isExpiryTracked: Boolean(p.isExpiryTracked),
      canBeSold: p.canBeSold !== undefined ? Boolean(p.canBeSold) : true,
      canBePurchased: p.canBePurchased !== undefined ? Boolean(p.canBePurchased) : true,
      isAddon: Boolean(p.isAddon),
      takeawayPackagingFee: Number(p.takeawayPackagingFee || 0),
      shelfLifeDays: p.shelfLifeDays != null ? Number(p.shelfLifeDays) : '',
      isActive: !p.isArchived,
      negativeStockMode: mode,
      allocationPolicy: p.allocationPolicy || '',
      hasVariants: Boolean(p.hasVariants),
      attributeLines: [],
      outletPrices: initialOutletPrices,
      warehouseOverrides: initialOverrides,
      uomConversions: initialConversions,
      comboItems: (p.comboItems || [])
        .filter((ci) => Boolean(ci.componentProductId))
        .map((ci) => ({
          componentProductId: String(ci.componentProductId),
          quantity: Number(ci.quantity) || 1,
        })),
    });
    setModalOpen(true);

    // Fetch full product details including outletPrices, warehouseSettings, uomConversions, comboItems, and attributeLines
    try {
      const full = await api.get<any>(`/catalog/products/${p.id}`);
      if (full) {
        let fullMode: 'INHERIT' | 'ALLOW' | 'BLOCK' = 'INHERIT';
        if (full.blockNegativeStock === false) fullMode = 'ALLOW';
        else if (full.blockNegativeStock === true) fullMode = 'BLOCK';

        const existingOutletPrices = full.outletPrices || [];
        const updatedOutletPrices: OutletPriceFormItem[] = displayOutlets.map((ot) => {
          const found = existingOutletPrices.find((op: any) => op.outletId === ot.id);
          return {
            outletId: ot.id,
            outletName: ot.name,
            outletCode: ot.code,
            sellingPrice: found && found.sellingPrice !== null && found.sellingPrice !== undefined ? found.sellingPrice : '',
            purchasePrice: found && found.purchasePrice !== null && found.purchasePrice !== undefined ? found.purchasePrice : '',
            valuationCost: found && found.valuationCost !== null && found.valuationCost !== undefined ? found.valuationCost : '',
            taxRate: found && found.taxRate !== null && found.taxRate !== undefined ? found.taxRate : '',
            salesTaxIds: found && found.salesTaxIds ? found.salesTaxIds : null,
            purchaseTaxIds: found && found.purchaseTaxIds ? found.purchaseTaxIds : null,
            minStock: found && found.minStock !== null && found.minStock !== undefined ? found.minStock : '',
            maxStock: found && found.maxStock !== null && found.maxStock !== undefined ? found.maxStock : '',
            isActive: found && found.isActive !== undefined ? Boolean(found.isActive) : true,
            isSoldOut: found && found.isSoldOut !== undefined ? Boolean(found.isSoldOut) : false,
          };
        });

        const existingSettings = full.warehouseSettings || [];
        const updatedOverrides: WarehouseOverrideFormItem[] = warehouses.map((w) => {
          const found = existingSettings.find((s: any) => s.warehouseId === w.id);
          return {
            warehouseId: w.id,
            warehouseName: w.name,
            warehouseCode: w.code,
            outletId: w.outlet?.id || (w as any).outletId || found?.warehouse?.outlet?.id || displayOutlets[0]?.id || 'default-outlet',
            outletName: w.outlet?.name || found?.warehouse?.outlet?.name || 'Utama',
            isSalesWarehouse: w.isSalesWarehouse ?? true,
            sellingPrice: found && found.sellingPrice !== null && found.sellingPrice !== undefined ? found.sellingPrice : '',
            purchasePrice: found && found.purchasePrice !== null && found.purchasePrice !== undefined ? found.purchasePrice : '',
            minStock: found && found.minStock !== null && found.minStock !== undefined ? found.minStock : '',
            maxStock: found && found.maxStock !== null && found.maxStock !== undefined ? found.maxStock : '',
            rackLocation: found?.rackLocation || '',
          };
        });

        const loadedComboItems = (full.comboItems || [])
          .filter((ci: any) => Boolean(ci.componentProductId))
          .map((ci: any) => ({
            componentProductId: String(ci.componentProductId),
            quantity: Number(ci.quantity) || 1,
          }));

        const loadedConversions: ProductUomConversionFormItem[] = (full.uomConversions || []).map((c: any) => ({
          id: c.id,
          fromUomId: c.fromUomId,
          toUomId: c.toUomId || full.baseUomId,
          conversionRatio: c.conversionRatio,
          fromUomCode: c.fromUom?.code,
          fromUomName: c.fromUom?.name,
        }));

        const loadedAttrLines = (full.attributeLines || []).map((al: any) => ({
          attributeId: al.attributeId,
          values: (al.values || []).map((v: any) => ({
            attributeValueId: v.attributeValueId,
            priceExtra: Number(v.priceExtra) || 0,
          })),
        }));

        setFormData((prev) => ({
          ...prev,
          type: full.type || prev.type,
          hasVariants: Boolean(full.hasVariants),
          attributeLines: loadedAttrLines,
          comboItems: loadedComboItems.length > 0 ? loadedComboItems : prev.comboItems,
          uomConversions: loadedConversions.length > 0 ? loadedConversions : prev.uomConversions,
          imageUrl: full.imageUrl !== undefined ? (full.imageUrl || '') : prev.imageUrl,
          barcode: full.barcode !== undefined ? (full.barcode || '') : prev.barcode,
          description: full.description !== undefined ? (full.description || '') : prev.description,
          isActive: full.isArchived !== undefined ? !full.isArchived : prev.isActive,
          isExpiryTracked: full.isExpiryTracked !== undefined ? Boolean(full.isExpiryTracked) : prev.isExpiryTracked,
          isAddon: full.isAddon !== undefined ? Boolean(full.isAddon) : prev.isAddon,
          takeawayPackagingFee: full.takeawayPackagingFee !== undefined ? Number(full.takeawayPackagingFee || 0) : prev.takeawayPackagingFee,
          shelfLifeDays: full.shelfLifeDays !== undefined ? (full.shelfLifeDays != null ? Number(full.shelfLifeDays) : '') : prev.shelfLifeDays,
          negativeStockMode: fullMode,
          allocationPolicy: full.allocationPolicy !== undefined ? (full.allocationPolicy || '') : prev.allocationPolicy,
          salesTaxIds: Array.isArray(full.salesTaxIds) ? full.salesTaxIds : prev.salesTaxIds,
          purchaseTaxIds: Array.isArray(full.purchaseTaxIds) ? full.purchaseTaxIds : prev.purchaseTaxIds,
          outletPrices: updatedOutletPrices,
          warehouseOverrides: updatedOverrides,
        }));
      }
    } catch (err) {
      console.warn('Could not load full product details:', err);
    }
  };

  // Open Valuation Adjustment Modal
  const openValuationAdjustModal = (outletId: string, currentVal: number | '') => {
    setValAdjustOutletId(outletId);
    setValAdjustCost(typeof currentVal === 'number' ? currentVal : formData.basePurchasePrice || 0);
    setValAdjustReason('');
    setValAdjustModalOpen(true);
  };

  // Save Valuation Adjustment
  const handleSaveValuationAdjust = async () => {
    if (!editingId || !valAdjustOutletId) return;
    setIsAdjustingVal(true);
    try {
      await api.post(`/catalog/products/${editingId}/outlet-prices/${valAdjustOutletId}/adjust-valuation`, {
        valuationCost: Number(valAdjustCost),
        reason: valAdjustReason.trim() || undefined,
      });

      // Update local outlet prices state
      setFormData((prev) => ({
        ...prev,
        outletPrices: prev.outletPrices.map((p) =>
          p.outletId === valAdjustOutletId ? { ...p, valuationCost: Number(valAdjustCost) } : p,
        ),
      }));

      showNotification('success', (locale === 'id' ? 'Nilai valuasi produk dan pergerakan stok berhasil diperbarui!' : 'Product valuation and stock movements updated successfully!'));
      setValAdjustModalOpen(false);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyesuaikan nilai valuasi' : 'Failed to adjust valuation'));
    } finally {
      setIsAdjustingVal(false);
    }
  };

  // Handle Image File Selection
  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  // Save Product (Create or Edit)
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.sku.trim() || !formData.baseUomId) {
      setFormError((locale === 'id' ? 'Mohon lengkapi Nama Produk, SKU, dan Satuan Dasar (UOM)' : 'Please complete Product Name, SKU, and Base Unit (UOM)'));
      return;
    }
    if (formData.isExpiryTracked && !(Number(formData.shelfLifeDays) > 0)) {
      setFormError(
        locale === 'id'
          ? 'Produk wajib lacak kedaluwarsa harus memiliki Masa Simpan (hari) lebih dari 0.'
          : 'Expiry-tracked products require a Shelf Life (days) greater than 0.',
      );
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const payload: any = {
        sku: formData.sku.trim(),
        name: formData.name.trim(),
        hasVariants: Boolean(formData.hasVariants),
        attributeLines: formData.hasVariants
          ? formData.attributeLines
              .filter((al) => al.attributeId && al.values && al.values.length > 0)
              .map((al) => ({
                attributeId: al.attributeId,
                values: al.values.map((v) => ({
                  attributeValueId: v.attributeValueId,
                  priceExtra: Number(v.priceExtra) || 0,
                })),
              }))
          : [],
        barcode: formData.barcode?.trim() ? formData.barcode.trim() : null,
        imageUrl: formData.imageUrl ? formData.imageUrl : null,
        description: formData.description?.trim() ? formData.description.trim() : null,
        categoryId: formData.categoryId ? formData.categoryId : null,
        brandId: formData.brandId ? formData.brandId : null,
        baseUomId: formData.baseUomId,
        type: formData.type,
        comboItems:
          formData.type === 'COMBO'
            ? formData.comboItems.filter((ci) => ci.componentProductId && ci.quantity > 0)
            : undefined,
        uomConversions: formData.uomConversions
          .filter((c) => c.fromUomId && c.fromUomId !== formData.baseUomId && Number(c.conversionRatio) > 0)
          .map((c) => ({
            fromUomId: c.fromUomId,
            toUomId: formData.baseUomId,
            conversionRatio: Number(c.conversionRatio),
          })),
        baseSellingPrice: Number(formData.baseSellingPrice) || 0,
        basePurchasePrice: Number(formData.basePurchasePrice) || 0,
        salesTaxIds: formData.salesTaxIds,
        purchaseTaxIds: formData.purchaseTaxIds,
        isLotTracked: Boolean(formData.isLotTracked),
        isExpiryTracked: Boolean(formData.isExpiryTracked),
        canBeSold: Boolean(formData.canBeSold),
        canBePurchased: Boolean(formData.canBePurchased),
        isAddon: Boolean(formData.isAddon),
        takeawayPackagingFee: Number(formData.takeawayPackagingFee) || 0,
        shelfLifeDays: formData.shelfLifeDays !== '' ? Number(formData.shelfLifeDays) : null,
        isArchived: !formData.isActive,
        allocationPolicy: formData.allocationPolicy ? formData.allocationPolicy : null,
        blockNegativeStock:
          formData.negativeStockMode === 'INHERIT'
            ? null
            : formData.negativeStockMode === 'BLOCK',
        outletPrices: formData.outletPrices.map((op) => ({
          outletId: op.outletId,
          sellingPrice: op.sellingPrice !== '' ? Number(op.sellingPrice) : null,
          purchasePrice: op.purchasePrice !== '' ? Number(op.purchasePrice) : null,
          valuationCost: op.valuationCost !== '' ? Number(op.valuationCost) : null,
          taxRate: op.taxRate !== '' ? Number(op.taxRate) : null,
          salesTaxIds: op.salesTaxIds ? op.salesTaxIds : null,
          purchaseTaxIds: op.purchaseTaxIds ? op.purchaseTaxIds : null,
          minStock: op.minStock !== '' ? Number(op.minStock) : null,
          maxStock: op.maxStock !== '' ? Number(op.maxStock) : null,
          isActive: Boolean(op.isActive),
          isSoldOut: Boolean(op.isSoldOut),
        })),
        warehouseOverrides: formData.warehouseOverrides
          .filter(
            (w) =>
              w.sellingPrice !== '' ||
              w.purchasePrice !== '' ||
              w.minStock !== '' ||
              w.maxStock !== '' ||
              (w.rackLocation && w.rackLocation.trim() !== ''),
          )
          .map((w) => ({
            warehouseId: w.warehouseId,
            sellingPrice: w.sellingPrice !== '' ? Number(w.sellingPrice) : null,
            purchasePrice: w.purchasePrice !== '' ? Number(w.purchasePrice) : null,
            minStock: w.minStock !== '' ? Number(w.minStock) : null,
            maxStock: w.maxStock !== '' ? Number(w.maxStock) : null,
            rackLocation: w.rackLocation?.trim() || null,
          })),
      };

      if (editingId) {
        await api.put(`/catalog/products/${editingId}`, payload);
        showNotification('success', (locale === 'id' ? 'Produk berhasil diperbarui' : 'Product updated successfully'));
      } else {
        payload.code = formData.code.trim() || `PRD-${Date.now().toString().slice(-6)}`;
        await api.post('/catalog/products', payload);
        showNotification('success', (locale === 'id' ? 'Produk baru berhasil ditambahkan' : 'New product added successfully'));
      }
      setModalOpen(false);
      loadProducts();
    } catch (err: any) {
      setFormError(err.message || (locale === 'id' ? 'Gagal menyimpan produk' : 'Failed to save product'));
    } finally {
      setIsSaving(false);
    }
  };

  // Archive / Unarchive Product
  const handleToggleArchive = async (p: ProductItem) => {
    try {
      if (p.isArchived) {
        await api.post(`/catalog/products/${p.id}/unarchive`, {});
        showNotification('success', (locale === 'id' ? `Produk '${p.name}' berhasil diaktifkan kembali` : `Product '${p.name}' reactivated successfully`));
      } else {
        await api.post(`/catalog/products/${p.id}/archive`, {});
        showNotification('success', (locale === 'id' ? `Produk '${p.name}' berhasil diarsipkan` : `Product '${p.name}' archived successfully`));
      }
      loadProducts();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengubah status arsip produk' : 'Failed to change product archive status'));
    }
  };

  // Export Products to CSV
  const handleExportCSV = async () => {
    try {
      const data = await api.get<any[]>('/catalog/products-export');
      if (!data || data.length === 0) {
        showNotification('error', (locale === 'id' ? 'Tidak ada data produk untuk diekspor' : 'No product data to export'));
        return;
      }

      const headers = [
        'SKU',
        'Kode',
        'Nama Produk',
        'Barcode',
        'Kategori',
        'Brand',
        'Satuan (UOM)',
        'Harga Jual',
        'Harga Beli',
        'Lacak Lot',
        'URL Foto',
        'Deskripsi',
      ];

      const csvRows = [
        headers.join(','),
        ...data.map((row) =>
          [
            `"${row.sku || ''}"`,
            `"${row.code || ''}"`,
            `"${(row.name || '').replace(/"/g, '""')}"`,
            `"${row.barcode || ''}"`,
            `"${row.categoryName || ''}"`,
            `"${row.brandName || ''}"`,
            `"${row.uomName || 'Unit'}"`,
            row.baseSellingPrice || 0,
            row.basePurchasePrice || 0,
            row.isLotTracked ? 'TRUE' : 'FALSE',
            `"${row.imageUrl || ''}"`,
            `"${(row.description || '').replace(/"/g, '""')}"`,
          ].join(','),
        ),
      ];

      const csvString = '\uFEFF' + csvRows.join('\r\n');
      const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `RjPOS_Katalog_Produk_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showNotification('success', t('master.exportSuccess'));
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengekspor data produk' : 'Failed to export product data'));
    }
  };

  // Download Sample Import Template
  const handleDownloadTemplate = () => {
    const headers = [
      'SKU',
      'Kode',
      'Nama Produk',
      'Barcode',
      'Kategori',
      'Brand',
      'Satuan (UOM)',
      'Harga Jual',
      'Harga Beli',
      'Lacak Lot',
      'URL Foto',
      'Deskripsi',
    ];

    const sampleRows = [
      'SKU-INDOMIE-01,PRD-IND-01,Indomie Goreng 85g,899888123001,Makanan,Indofood,PCS,3500,2800,FALSE,,Mie instan goreng spesial',
      'SKU-TEH-BOTOL,PRD-TEH-01,Teh Botol Sosro 450ml,899888123002,Minuman,Sosro,BTL,6000,4500,TRUE,,Minuman teh melati',
      'SKU-KOPI-KAPAL,PRD-KOP-01,Kopi Kapal Api Spesial Mix,899888123003,Minuman,Kapal Api,SACHET,2000,1500,FALSE,,Kopi bubuk instan sachet',
    ];

    const csvContent = '\uFEFF' + [headers.join(','), ...sampleRows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'Template_Import_Produk_RjPOS.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Parse and Submit Import CSV
  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      setImportErrors([locale === 'id' ? 'Silakan pilih file CSV terlebih dahulu.' : 'Please select a CSV file first.']);
      return;
    }

    setIsImporting(true);
    setImportErrors([]);
    setImportSuccessMsg(null);

    try {
      const text = await importFile.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');

      if (lines.length <= 1) {
        setImportErrors([(locale === 'id' ? 'File CSV kosong atau hanya berisi baris judul.' : 'CSV file is empty or contains only the header row.')]);
        setIsImporting(false);
        return;
      }

      // Parse CSV lines into objects
      const items: any[] = [];
      const localErrors: string[] = [];

      for (let i = 1; i < lines.length; i++) {
        const rowNum = i + 1;
        const line = lines[i];
        if (!line) continue;
        const cols = line.match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g) || line.split(',');
        const cleanCols = cols.map((c) => c.replace(/^"|"$/g, '').trim());

        const sku = cleanCols[0];
        const code = cleanCols[1] || sku;
        const name = cleanCols[2];
        const barcode = cleanCols[3];
        const categoryName = cleanCols[4];
        const brandName = cleanCols[5];
        const uomName = cleanCols[6];
        const baseSellingPrice = parseFloat(cleanCols[7] || '0');
        const basePurchasePrice = parseFloat(cleanCols[8] || '0');
        const isLotTracked = String(cleanCols[9]).toUpperCase() === 'TRUE';
        const imageUrl = cleanCols[10];
        const description = cleanCols[11];

        // Strict validation: every mandatory field must exist
        if (!sku) localErrors.push(`Baris ${rowNum}: Kolom 'SKU' kosong`);
        if (!name) localErrors.push(`Baris ${rowNum}: Kolom 'Nama Produk' kosong`);
        if (!uomName) localErrors.push(`Baris ${rowNum}: Kolom 'Satuan (UOM)' kosong`);
        if (isNaN(baseSellingPrice) || baseSellingPrice < 0) {
          localErrors.push(`Baris ${rowNum}: Kolom 'Harga Jual' tidak valid (harus angka >= 0)`);
        }

        items.push({
          sku,
          code,
          name,
          barcode,
          categoryName,
          brandName,
          uomName,
          baseSellingPrice,
          basePurchasePrice,
          isLotTracked,
          imageUrl,
          description,
        });
      }

      if (localErrors.length > 0) {
        setImportErrors(localErrors);
        setIsImporting(false);
        return;
      }

      // Submit to backend
      const res = await api.post<{ success: boolean; message: string; count: number }>('/catalog/products-import', {
        items,
      });

      setImportSuccessMsg(res.message || `Berhasil meng-import ${res.count} produk.`);
      showNotification('success', res.message || 'Import produk berhasil!');
      loadProducts();
      setTimeout(() => {
        setImportModalOpen(false);
        setImportFile(null);
        setImportSuccessMsg(null);
      }, 1500);
    } catch (err: any) {
      if (err.errors && Array.isArray(err.errors)) {
        setImportErrors(err.errors);
      } else {
        setImportErrors([err.message || (locale === 'id' ? 'Gagal meng-import produk. Periksa kembali format file Anda.' : 'Failed to import products. Please check your file format.')]);
      }
    } finally {
      setIsImporting(false);
    }
  };

  const currencyLocale = locale === 'id' ? 'id-ID' : 'en-US';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>{t('product.title')}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t('product.subtitle')}</p>
        </div>

        <div className="page-header-actions">
          {/* Export CSV Button */}
          <button
            type="button"
            onClick={handleExportCSV}
            className="btn btn-secondary"
            title="Download Katalog CSV"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>{t('master.export')}</span>
          </button>

          {/* Import CSV Button */}
          <button
            type="button"
            onClick={() => {
              setImportModalOpen(true);
              setImportErrors([]);
              setImportFile(null);
            }}
            className="btn btn-secondary"
            title={locale === 'id' ? 'Import Produk Massal' : 'Bulk Product Import'}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span>{t('master.import')}</span>
          </button>

          {/* Add Product Button */}
          <button type="button" onClick={openCreateModal} className="btn btn-primary">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>{t('product.create')}</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', alignItems: 'center' }}>
          {/* Search Input */}
          <div style={{ position: 'relative' }}>
            <input
              type="text"
              className="form-input"
              placeholder={`${t('common.search')} (SKU, Barcode, ${locale === 'id' ? 'Nama' : 'Name'})...`}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          {/* Category Filter */}
          <select
            className="form-select"
            value={selectedCategory}
            onChange={(e) => {
              setSelectedCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('product.filterCategory')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>

          {/* Brand Filter */}
          <select
            className="form-select"
            value={selectedBrand}
            onChange={(e) => {
              setSelectedBrand(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('product.filterBrand')}</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          {/* Archived Toggle */}
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', color: 'var(--text-muted)' }}>
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            <span>{locale === 'id' ? 'Termasuk Produk Arsip' : 'Include Archived Products'}</span>
          </label>
        </div>
      </div>

      {/* Product Data Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: '60px' }}>{locale === 'id' ? 'Foto' : 'Photo'}</th>
              <th>{locale === 'id' ? 'SKU & Barcode' : 'SKU & Barcode'}</th>
              <th>{t('product.name')}</th>
              <th>{t('product.category')} / Brand</th>
              <th>{t('product.uom')}</th>
              <th>{t('product.sellingPrice')}</th>
              <th>{locale === 'id' ? 'Status' : 'Status'}</th>
              <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                  {locale === 'id' ? "Tidak ada produk ditemukan." : "No products found."}
                </td>
              </tr>
            ) : (
              products.map((p) => (
                <tr key={p.id}>
                  {/* Image Thumbnail */}
                  <td>
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        style={{ width: '42px', height: '42px', borderRadius: 'var(--radius-sm)', objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-subtle)',
                          display: 'grid',
                          placeItems: 'center',
                          color: 'var(--text-subtle)',
                          fontSize: '18px',
                        }}
                      >
                        📦
                      </div>
                    )}
                  </td>

                  {/* SKU & Barcode */}
                  <td>
                    <strong style={{ display: 'block', color: 'var(--brand-ocean)' }}>{p.sku}</strong>
                    {p.barcode && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{p.barcode}</span>}
                  </td>

                  {/* Name & Type */}
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span>{p.name}</span>
                      {p.type === 'COMBO' && (
                        <span className="badge" style={{ backgroundColor: 'rgba(147, 51, 234, 0.15)', color: '#9333EA', fontSize: '10px', padding: '2px 6px', fontWeight: 700 }}>
                          {t('product.badgeCombo')}
                        </span>
                      )}
                      {p.type === 'SERVICE' && (
                        <span className="badge" style={{ backgroundColor: 'rgba(234, 179, 8, 0.15)', color: 'var(--color-warning-text)', fontSize: '10px', padding: '2px 6px', fontWeight: 700 }}>
                          {t('product.badgeService')}
                        </span>
                      )}
                      {p.type === 'CONSUMABLE' && (
                        <span className="badge badge-neutral" style={{ fontSize: '10px', padding: '2px 6px' }}>
                          {t('product.badgeConsumable')}
                        </span>
                      )}
                      {p.hasVariants && (
                        <span
                          className="badge"
                          style={{
                            backgroundColor: 'var(--color-info-bg)',
                            color: 'var(--brand-ocean)',
                            fontSize: '10px',
                            padding: '2px 7px',
                            fontWeight: 700,
                            borderRadius: '12px',
                          }}
                        >
                          {p.variants?.length ? `${p.variants.length} Varian` : 'Multi-Varian'}
                        </span>
                      )}
                      {p.isAddon && (
                        <span
                          className="badge"
                          style={{
                            backgroundColor: 'var(--color-success-bg)',
                            color: 'var(--color-success-text)',
                            fontSize: '10px',
                            padding: '2px 7px',
                            fontWeight: 700,
                            borderRadius: '12px',
                          }}
                        >
                          Add-on / Topping
                        </span>
                      )}
                      {p.hasActiveKitBom && (
                        <span
                          className="badge"
                          style={{
                            backgroundColor: 'var(--color-warning-bg)',
                            color: 'var(--color-warning-text)',
                            fontSize: '10px',
                            padding: '2px 7px',
                            fontWeight: 700,
                            borderRadius: '12px',
                          }}
                          title={`Estimasi porsi tersedia: ${p.availableStock ?? 0}`}
                        >
                          {locale === 'id' ? 'Resep BoM' : 'BoM Recipe'} ({p.availableStock ?? 0} {locale === 'id' ? 'porsi' : 'portions'})
                        </span>
                      )}
                      {Number(p.takeawayPackagingFee || 0) > 0 && (
                        <span
                          className="badge"
                          style={{
                            backgroundColor: 'rgba(99, 102, 241, 0.12)',
                            color: '#4F46E5',
                            fontSize: '10px',
                            padding: '2px 7px',
                            fontWeight: 700,
                            borderRadius: '12px',
                          }}
                        >
                          Kemasan +Rp {Number(p.takeawayPackagingFee).toLocaleString(currencyLocale)}
                        </span>
                      )}
                      {p.isSoldOut && (
                        <span
                          className="badge badge-danger"
                          style={{ fontSize: '10px', padding: '2px 7px', fontWeight: 700, borderRadius: '12px' }}
                        >
                          {locale === 'id' ? "86 Habis" : "86 Sold Out"}
                        </span>
                      )}
                    </div>
                    {p.description && (
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>
                        {p.description.slice(0, 40)}...
                      </span>
                    )}
                  </td>

                  {/* Category & Brand */}
                  <td>
                    <div>{p.category?.name || '-'}</div>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{p.brand?.name || '-'}</span>
                  </td>

                  {/* UOM */}
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span className="badge badge-primary" style={{ fontWeight: 700, alignSelf: 'flex-start' }}>
                        {p.baseUom?.name || p.baseUom?.code || 'Unit'}
                      </span>
                      {p.uomConversions && p.uomConversions.length > 0 && (
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {p.uomConversions.map((c, i) => (
                            <span
                              key={i}
                              className="badge badge-subtle"
                              style={{ fontSize: '10px', padding: '1px 6px', background: 'var(--color-success-bg)', color: 'var(--color-success-text)', border: '1px solid rgba(16, 185, 129, 0.25)' }}
                              title={`1 ${c.fromUom?.code || c.fromUom?.name || 'Satuan'} = ${c.conversionRatio} ${p.baseUom?.code || p.baseUom?.name || 'Unit'}`}
                            >
                              1 {c.fromUom?.code || c.fromUom?.name || 'Unit'} = {c.conversionRatio} {p.baseUom?.code || p.baseUom?.name || 'Unit'}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </td>

                  {/* Selling Price */}
                  <td>
                    <strong style={{ color: 'var(--text-main)' }}>
                      Rp {p.baseSellingPrice.toLocaleString(currencyLocale)}
                    </strong>
                  </td>

                  {/* Status: satu badge + atribut ringkas */}
                  <td>
                    {p.isArchived ? (
                      <span className="badge badge-danger">{locale === 'id' ? 'Diarsipkan' : 'Archived'}</span>
                    ) : (
                      <span className="badge badge-success">{locale === 'id' ? 'Aktif' : 'Active'}</span>
                    )}
                    <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)', marginTop: '4px', whiteSpace: 'nowrap' }}>
                      {[
                        p.canBeSold !== false ? (locale === 'id' ? 'Jual' : 'Sell') : null,
                        p.canBePurchased !== false ? (locale === 'id' ? 'Beli' : 'Buy') : null,
                        p.isLotTracked ? 'Lot' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </td>

                  {/* Action Buttons */}
                  <td style={{ textAlign: 'right' }}>
                    <ActionMenu
                      size="sm"
                      align="right"
                      actions={[
                        ...(p.hasVariants
                          ? [
                              {
                                label: (locale === 'id' ? 'Lihat Daftar Varian' : 'View Variant List'),
                                onClick: () => {
                                  window.location.href = `/catalog/variants?productId=${p.id}`;
                                },
                                icon: (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <rect x="2" y="3" width="6" height="6" rx="1" />
                                    <rect x="16" y="3" width="6" height="6" rx="1" />
                                    <rect x="9" y="15" width="6" height="6" rx="1" />
                                  </svg>
                                ),
                              },
                            ]
                          : []),
                        {
                          label: locale === 'id' ? 'Lihat Stok Gudang' : 'View Warehouse Stock',
                          onClick: () => openStockModal(p.id),
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                              <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                              <line x1="12" y1="22.08" x2="12" y2="12" />
                            </svg>
                          ),
                        },
                        {
                          label: locale === 'id' ? 'Cetak Label Barcode / Rak' : 'Print Barcode / Shelf Label',
                          onClick: () => {
                            setSelectedProductForLabel(p);
                            setSelectedVariantIdForLabel('all');
                            setLabelCopies(1);
                            setIsBarcodeLabelModalOpen(true);
                          },
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <line x1="3" y1="5" x2="3" y2="19" />
                              <line x1="6" y1="5" x2="6" y2="19" />
                              <line x1="10" y1="5" x2="10" y2="19" />
                              <line x1="13" y1="5" x2="13" y2="19" />
                              <line x1="17" y1="5" x2="17" y2="19" />
                              <line x1="21" y1="5" x2="21" y2="19" />
                            </svg>
                          ),
                        },
                        {
                          label: t('common.edit'),
                          onClick: () => openEditModal(p),
                          icon: (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                          ),
                        },
                        {
                          label: p.isArchived ? t('product.unarchive') : t('product.archive'),
                          onClick: () => handleToggleArchive(p),
                          variant: p.isArchived ? 'default' : 'danger',
                          icon: p.isArchived ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                              <path d="M7 11V7a5 5 0 0 1 9.9-1" />
                            </svg>
                          ) : (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="21 8 21 21 3 21 3 8" />
                              <rect x="1" y="3" width="22" height="5" />
                              <line x1="10" y1="12" x2="14" y2="12" />
                            </svg>
                          ),
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Standardized Pagination */}
        <Pagination
          currentPage={page}
          totalItems={total}
          pageSize={limit}
          onPageChange={setPage}
          onPageSizeChange={(sz) => {
            setLimit(sz);
            setPage(1);
          }}
          itemLabel={locale === 'id' ? 'produk' : 'products'}
        />
      </div>

      {/* Modal: Create / Edit Product */}
      <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)} zIndex={1050}>
        <form
          onSubmit={handleSaveProduct}
          style={{
            width: '100%',
            maxWidth: '1020px',
            maxHeight: 'calc(100vh - 40px)',
            height: 'min(860px, calc(100vh - 40px))',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
            overflow: 'hidden',
            margin: 'auto',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Header */}
          <div
            style={{
              flexShrink: 0,
              padding: '16px 24px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--color-info-bg)',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: '20px',
                  color: 'var(--brand-ocean)',
                }}
              >
                📦
              </div>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                  {editingId ? (locale === 'id' ? `Edit Master Produk: ${formData.name || formData.sku}` : `Edit Product Master: ${formData.name || formData.sku}`) : (locale === 'id' ? "Tambah Master Produk Baru" : "Add New Product Master")}
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {editingId ? (locale === 'id' ? "Atur data katalog master, harga acuan dasar, dan penyesuaian khusus per outlet." : "Manage master catalog data, base reference prices, and per-outlet adjustments.") : (locale === 'id' ? "Lengkapi data produk baru untuk katalog penjualan POS dan inventori." : "Complete the new product data for the POS sales catalog and inventory.")}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn btn-ghost btn-sm"
              style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0, display: 'grid', placeItems: 'center' }}
            >
              ✕
            </button>
          </div>

          {/* Segmented Modal Tabs */}
          <div
            style={{
              flexShrink: 0,
              padding: '10px 24px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              display: 'flex',
              gap: '10px',
            }}
          >
            <button
              type="button"
              onClick={() => setActiveModalTab('master')}
              style={{
                padding: '8px 18px',
                borderRadius: '8px',
                border: activeModalTab === 'master' ? '1px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                backgroundColor: activeModalTab === 'master' ? 'var(--color-info-bg)' : 'transparent',
                color: activeModalTab === 'master' ? 'var(--brand-ocean)' : 'var(--text-muted)',
                fontWeight: activeModalTab === 'master' ? 700 : 500,
                fontSize: '13px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>1. Informasi Utama & Master</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModalTab('outlets')}
              style={{
                padding: '8px 18px',
                borderRadius: '8px',
                border: activeModalTab === 'outlets' ? '1px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                backgroundColor: activeModalTab === 'outlets' ? 'var(--color-info-bg)' : 'transparent',
                color: activeModalTab === 'outlets' ? 'var(--brand-ocean)' : 'var(--text-muted)',
                fontWeight: activeModalTab === 'outlets' ? 700 : 500,
                fontSize: '13px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>2. {locale === 'id' ? `Pengaturan per Outlet (${displayOutlets.length} Cabang)` : `Per-Outlet Configuration (${displayOutlets.length} Outlets)`}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModalTab('variants')}
              style={{
                padding: '8px 18px',
                borderRadius: '8px',
                border: activeModalTab === 'variants' ? '1px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                backgroundColor: activeModalTab === 'variants' ? 'var(--color-info-bg)' : 'transparent',
                color: activeModalTab === 'variants' ? 'var(--brand-ocean)' : 'var(--text-muted)',
                fontWeight: activeModalTab === 'variants' ? 700 : 500,
                fontSize: '13px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                transition: 'all 0.15s ease',
              }}
            >
              <span>{locale === 'id' ? '3. Atribut & Varian' : '3. Attributes & Variants'} ({formData.hasVariants ? `${matrixCombinations.length} ${locale === 'id' ? 'Varian' : 'Variants'}` : (locale === 'id' ? 'Nonaktif' : 'Disabled')})</span>
            </button>
          </div>

          {/* Modal Scrollable Body */}
          <div
            id="product-modal-scroll-body"
            style={{
              padding: '20px 24px 36px 24px',
              overflowY: 'auto',
              overflowX: 'hidden',
              flex: '1 1 0px',
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
              overscrollBehavior: 'contain',
            }}
          >
                {/* Form Error Banner */}
                {formError && (
                  <div
                    style={{
                      padding: '12px 16px',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: 'var(--color-danger-bg)',
                      border: '1px solid var(--color-danger)',
                      color: 'var(--color-danger)',
                      fontSize: '13px',
                      fontWeight: 600,
                    }}
                  >
                    {formError}
                  </div>
                )}

                {/* TAB 1: INFORMASI UTAMA & MASTER */}
                {activeModalTab === 'master' && (
                  <>
                    {/* Section 1: Identitas & Gambar */}
                    <div
                      style={{
                        padding: '20px',
                        borderRadius: '12px',
                        border: '1px solid var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <h3 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 16px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {locale === 'id' ? 'Identitas SKU & Katalog Produk' : 'SKU & Catalog Identity'}
                      </h3>

                      {/* Photo Upload & Preview Row */}
                      <div style={{ display: 'flex', gap: '18px', alignItems: 'flex-start', marginBottom: '20px', flexWrap: 'wrap' }}>
                        {formData.imageUrl ? (
                          <div style={{ position: 'relative', width: '84px', height: '84px', flexShrink: 0 }}>
                            <img
                              src={formData.imageUrl}
                              alt="Preview"
                              style={{
                                width: '100%',
                                height: '100%',
                                borderRadius: '10px',
                                objectFit: 'cover',
                                border: '1px solid var(--border-strong)',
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
                                width: '22px',
                                height: '22px',
                                fontSize: '11px',
                                cursor: 'pointer',
                                display: 'grid',
                                placeItems: 'center',
                                boxShadow: '0 2px 4px rgba(0,0,0,0.25)',
                              }}
                              title={locale === 'id' ? 'Hapus Foto' : 'Remove Image'}
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <div
                            style={{
                              width: '84px',
                              height: '84px',
                              borderRadius: '10px',
                              border: '2px dashed var(--border-strong)',
                              display: 'grid',
                              placeItems: 'center',
                              color: 'var(--text-subtle)',
                              fontSize: '28px',
                              flexShrink: 0,
                              background: 'var(--bg-subtle)',
                            }}
                          >
                            📷
                          </div>
                        )}

                        <div style={{ flex: '1 1 260px' }}>
                          <label className="form-label" style={{ fontSize: '12px', marginBottom: '6px' }}>
                            {t('master.imageUpload')} (Maksimal 2MB)
                          </label>
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleImageFileChange}
                              style={{ fontSize: '12px', flex: '1 1 180px' }}
                            />
                            <input
                              type="text"
                              className="form-input"
                              placeholder={(locale === 'id' ? "Atau URL gambar web..." : "Or web image URL...")}
                              value={formData.imageUrl}
                              onChange={(e) => setFormData((prev) => ({ ...prev, imageUrl: e.target.value }))}
                              style={{ fontSize: '12px', flex: '1 1 200px' }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* SKU & Barcode */}
                      <div className="grid-2" style={{ marginBottom: '14px' }}>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">{t('product.sku')} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="SKU-INDOMIE-01"
                            value={formData.sku}
                            onChange={(e) => setFormData((prev) => ({ ...prev, sku: e.target.value }))}
                            required
                            style={{ fontFamily: 'monospace', fontWeight: 700 }}
                          />
                        </div>

                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">{t('product.barcode')}</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder={locale === 'id' ? "Scan atau ketik barcode UPC..." : "Scan or type UPC barcode..."}
                            value={formData.barcode}
                            onChange={(e) => setFormData((prev) => ({ ...prev, barcode: e.target.value }))}
                            style={{ fontFamily: 'monospace' }}
                          />
                        </div>
                      </div>

                      {/* Product Name */}
                      <div className="form-group" style={{ marginBottom: '14px' }}>
                        <label className="form-label">{t('product.name')} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder={locale === 'id' ? "Contoh: Indomie Goreng Spesial 85g" : "Example: Instant Fried Noodles 85g"}
                          value={formData.name}
                          onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                          required
                          style={{ fontWeight: 600 }}
                        />
                      </div>

                      {/* Product Type Selector */}
                      <div style={{ marginBottom: '16px', padding: '14px 16px', borderRadius: '10px', background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}>
                        <label className="form-label" style={{ marginBottom: '8px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {t('product.type')} <span style={{ color: 'var(--color-danger)' }}>*</span>
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
                          {[
                            { value: 'STORABLE', label: t('product.typeStorable'), icon: '📦', desc: t('product.typeStorableDesc') },
                            { value: 'CONSUMABLE', label: t('product.typeConsumable'), icon: '☕', desc: t('product.typeConsumableDesc') },
                            { value: 'SERVICE', label: t('product.typeService'), icon: '⚡', desc: t('product.typeServiceDesc') },
                            { value: 'COMBO', label: t('product.typeCombo'), icon: '🎁', desc: t('product.typeComboDesc') },
                          ].map((tOption) => {
                            const isSelected = formData.type === tOption.value;
                            return (
                              <button
                                key={tOption.value}
                                type="button"
                                onClick={() => setFormData((prev) => ({ ...prev, type: tOption.value as any }))}
                                style={{
                                  padding: '10px 12px',
                                  borderRadius: '8px',
                                  border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-strong)',
                                  backgroundColor: isSelected ? 'var(--color-info-bg)' : 'var(--bg-surface)',
                                  color: isSelected ? 'var(--brand-ocean)' : 'var(--text-main)',
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '3px',
                                }}
                              >
                                <div style={{ fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span>{tOption.label}</span>
                                </div>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{tOption.desc}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Category, Brand, UOM */}
                      <div className="grid-3">
                        <div className="form-group" style={{ margin: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                            <label className="form-label" style={{ margin: 0 }}>{t('product.category')}</label>
                            <button
                              type="button"
                              onClick={() => {
                                setQuickCatForm({ code: `CAT_${Date.now().toString().slice(-4)}`, name: '' });
                                setQuickCatOpen(true);
                              }}
                              style={{ background: 'none', border: 'none', color: 'var(--brand-ocean)', fontSize: '11px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                            >
                              {t('product.quickAdd')}
                            </button>
                          </div>
                          <select
                            className="form-select"
                            value={formData.categoryId}
                            onChange={(e) => setFormData((prev) => ({ ...prev, categoryId: e.target.value }))}
                          >
                            <option value="">-- {t('product.filterCategory')} --</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} ({c.code})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="form-group" style={{ margin: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                            <label className="form-label" style={{ margin: 0 }}>{t('product.brand')}</label>
                            <button
                              type="button"
                              onClick={() => {
                                setQuickBrandForm({ code: `BRD_${Date.now().toString().slice(-4)}`, name: '' });
                                setQuickBrandOpen(true);
                              }}
                              style={{ background: 'none', border: 'none', color: 'var(--brand-ocean)', fontSize: '11px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                            >
                              {t('product.quickAdd')}
                            </button>
                          </div>
                          <select
                            className="form-select"
                            value={formData.brandId}
                            onChange={(e) => setFormData((prev) => ({ ...prev, brandId: e.target.value }))}
                          >
                            <option value="">-- {t('product.filterBrand')} --</option>
                            {brands.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="form-group" style={{ margin: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                            <label className="form-label" style={{ margin: 0 }}>{t('product.uom')} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                            <button
                              type="button"
                              onClick={() => {
                                setQuickUomForm({ code: '', name: '', symbol: '' });
                                setQuickUomOpen(true);
                              }}
                              style={{ background: 'none', border: 'none', color: 'var(--brand-ocean)', fontSize: '11px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                            >
                              {t('product.quickAdd')}
                            </button>
                          </div>
                          <select
                            className="form-select"
                            value={formData.baseUomId}
                            onChange={(e) => setFormData((prev) => ({ ...prev, baseUomId: e.target.value }))}
                            required
                          >
                            <option value="">-- {t('product.uom')} --</option>
                            {uoms.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.code})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Section: Konversi Satuan Produk (UOM Conversions) */}
                    <div
                      style={{
                        padding: '20px',
                        borderRadius: '12px',
                        border: '1px solid rgba(16, 185, 129, 0.3)',
                        backgroundColor: 'var(--color-success-bg)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                        <div>
                          <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0, color: 'var(--color-success)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {locale === 'id' ? 'Konversi Satuan Produk (UoM Conversions)' : 'Product UoM Conversions'}
                          </h3>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '3px 0 0' }}>
                            {locale === 'id'
                              ? 'Atur satuan alternatif bertingkat (contoh: 1 DUS = 24 PCS, 1 PAK = 12 PCS). Satuan ini akan otomatis tersedia di seluruh input transaksi.'
                              : 'Set tiered unit conversions (e.g. 1 DUS = 24 PCS). These units will be selectable in all transactions.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddUomConversion}
                          disabled={!formData.baseUomId}
                          className="btn btn-sm"
                          style={{
                            background: 'var(--color-success-bg)',
                            color: 'var(--color-success-text)',
                            border: '1px solid rgba(16, 185, 129, 0.35)',
                            fontWeight: 700,
                            padding: '6px 14px',
                            cursor: formData.baseUomId ? 'pointer' : 'not-allowed',
                            opacity: formData.baseUomId ? 1 : 0.5,
                          }}
                        >
                          + {locale === 'id' ? 'Tambah Konversi Satuan' : 'Add UoM Conversion'}
                        </button>
                      </div>

                      {!formData.baseUomId ? (
                        <div style={{ padding: '16px', textAlign: 'center', background: 'var(--bg-surface)', borderRadius: '8px', border: '1px dashed var(--border-subtle)', color: 'var(--text-muted)', fontSize: '12px' }}>
                          {locale === 'id' ? 'Pilih Satuan Dasar (Base UoM) terlebih dahulu untuk mengaktifkan pengaturan konversi satuan.' : 'Select Base UoM first to enable conversion configuration.'}
                        </div>
                      ) : formData.uomConversions.length === 0 ? (
                        <div style={{ padding: '16px', textAlign: 'center', background: 'var(--bg-surface)', borderRadius: '8px', border: '1px dashed var(--border-subtle)', color: 'var(--text-muted)', fontSize: '12px' }}>
                          {locale === 'id' ? 'Belum ada konversi satuan. Produk ini menggunakan satuan dasar' : 'No conversion yet. Product uses base unit'}{' '}
                          <strong>{uoms.find((u) => u.id === formData.baseUomId)?.code || uoms.find((u) => u.id === formData.baseUomId)?.name || 'Unit'}</strong>.{' '}
                          {locale === 'id' ? 'Klik tombol di atas jika produk ini juga diperjualbelikan dalam Dus, Pak, Karton, dll.' : 'Click button above if sold in Boxes, Packs, etc.'}
                        </div>
                      ) : (
                        <div style={{ overflowX: 'auto', backgroundColor: 'var(--bg-surface)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                          <table className="data-table" style={{ margin: 0, fontSize: '12px' }}>
                            <thead>
                              <tr style={{ backgroundColor: 'var(--color-success-bg)' }}>
                                <th style={{ width: '35%' }}>{locale === 'id' ? 'Satuan Konversi / Kemasan' : 'Conversion Unit'}</th>
                                <th style={{ width: '25%', textAlign: 'center' }}>{locale === 'id' ? 'Jumlah Satuan Dasar' : 'Ratio to Base'}</th>
                                <th style={{ width: '30%' }}>{locale === 'id' ? 'Satuan Dasar (Base)' : 'Base Unit'}</th>
                                <th style={{ width: '10%', textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Action'}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {formData.uomConversions.map((conv, idx) => {
                                const selectedBaseUom = uoms.find((u) => u.id === formData.baseUomId);
                                const availableFromUoms = uoms.filter((u) => u.id !== formData.baseUomId);
                                const currentRatio = typeof conv.conversionRatio === 'number' ? conv.conversionRatio : 1;
                                const currentFromUom = uoms.find((u) => u.id === conv.fromUomId);
                                const stdFactor = findStandardFactor(uomStandards, conv.fromUomId, formData.baseUomId);

                                return (
                                  <tr key={idx}>
                                    <td>
                                      <select
                                        className="form-select"
                                        value={conv.fromUomId}
                                        onChange={(e) => handleUpdateUomConversion(idx, 'fromUomId', e.target.value)}
                                        style={{ height: '36px', fontSize: '12px', fontWeight: 600 }}
                                      >
                                        {availableFromUoms.map((u) => (
                                          <option key={u.id} value={u.id}>
                                            1 {u.name} ({u.code})
                                          </option>
                                        ))}
                                      </select>
                                    </td>
                                    <td>
                                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                                        <span style={{ fontWeight: 700, color: 'var(--text-muted)' }}>=</span>
                                        <input
                                          type="number"
                                          min="0.0001"
                                          step="any"
                                          className="form-input"
                                          value={conv.conversionRatio}
                                          onChange={(e) => handleUpdateUomConversion(idx, 'conversionRatio', e.target.value)}
                                          style={{ width: '100px', height: '36px', textAlign: 'center', fontSize: '13px', fontWeight: 700, fontFamily: 'var(--font-mono)' }}
                                          placeholder="1"
                                          required
                                        />
                                      </div>
                                      {stdFactor !== null && differsFromStandard(Number(conv.conversionRatio), stdFactor) && (
                                        <div
                                          role="alert"
                                          style={{ marginTop: '6px', fontSize: '11px', fontWeight: 600, color: 'var(--color-warning-text)', textAlign: 'center' }}
                                        >
                                          ⚠ {locale === 'id'
                                            ? `Standar: 1 ${currentFromUom?.code || ''} = ${roundFactor(stdFactor)} ${selectedBaseUom?.code || ''}. Pastikan angka ini benar.`
                                            : `Standard: 1 ${currentFromUom?.code || ''} = ${roundFactor(stdFactor)} ${selectedBaseUom?.code || ''}. Make sure this is correct.`}
                                        </div>
                                      )}
                                    </td>
                                    <td>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        <span className="badge badge-primary" style={{ padding: '4px 10px', fontSize: '12px' }}>
                                          {selectedBaseUom?.name || selectedBaseUom?.code || 'Unit'} ({selectedBaseUom?.code || 'Unit'})
                                        </span>
                                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                          (1 {currentFromUom?.code || currentFromUom?.name || 'Unit'} = {currentRatio} {selectedBaseUom?.code || selectedBaseUom?.name || 'Unit'})
                                        </span>
                                      </div>
                                    </td>
                                    <td style={{ textAlign: 'center' }}>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveUomConversion(idx)}
                                        className="btn btn-ghost btn-sm"
                                        style={{ color: 'var(--color-danger)', fontSize: '14px', padding: '4px 8px' }}
                                        title={locale === 'id' ? "Hapus Konversi" : "Remove Conversion"}
                                      >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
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

                    {/* Section: Komponen Paket Bundling (Khusus Tipe COMBO) */}
                    {formData.type === 'COMBO' && (
                      <div
                        style={{
                          padding: '20px',
                          borderRadius: '12px',
                          border: '2px solid rgba(147, 51, 234, 0.4)',
                          backgroundColor: 'rgba(147, 51, 234, 0.04)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '12px' }}>
                          <div>
                            <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0, color: '#9333EA', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              {t('product.comboComponents')}
                            </h3>
                            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '3px 0 0' }}>
                              {t('product.comboComponentsDesc')}
                            </p>
                          </div>

                          {/* Searchable Component Product Autocomplete Dropdown */}
                          <ComboProductSearchPicker
                            products={products}
                            editingId={editingId}
                            selectedComponentIds={formData.comboItems.map((ci) => ci.componentProductId)}
                            onSelectProduct={addComponentToCombo}
                            currencyLocale={currencyLocale}
                            t={t}
                          />
                        </div>

                        {formData.comboItems.length === 0 ? (
                          <div
                            style={{
                              padding: '24px',
                              textAlign: 'center',
                              backgroundColor: 'var(--bg-surface)',
                              borderRadius: '10px',
                              border: '1px dashed rgba(147, 51, 234, 0.3)',
                              color: 'var(--text-muted)',
                              fontSize: '13px',
                            }}
                          >
                            {t('product.noComponents')}
                            <div style={{ fontSize: '12px', marginTop: '6px', color: 'var(--text-subtle)' }}>
                              {t('product.noComponentsHint')}
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            {/* Component Items Table */}
                            <div style={{ overflowX: 'auto', backgroundColor: 'var(--bg-surface)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                              <table className="data-table" style={{ margin: 0 }}>
                                <thead>
                                  <tr style={{ backgroundColor: 'rgba(147, 51, 234, 0.08)' }}>
                                    <th>{t('product.componentName')}</th>
                                    <th style={{ width: '130px' }}>{t('product.qty')}</th>
                                    <th style={{ width: '130px' }}>{t('product.normalPrice')}</th>
                                    <th style={{ width: '140px' }}>{t('product.subtotalNormal')}</th>
                                    <th style={{ width: '60px', textAlign: 'center' }}>{t('product.deleteComponent')}</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {formData.comboItems.map((ci, idx) => {
                                    const p = products.find((prod) => prod.id === ci.componentProductId);
                                    const normalPrice = p?.baseSellingPrice || 0;
                                    const normalSubtotal = normalPrice * ci.quantity;

                                    return (
                                      <tr key={ci.componentProductId}>
                                        <td>
                                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{p?.name || ci.componentProductId}</div>
                                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                            SKU: {p?.sku || '-'} | {t('product.uom')}: {p?.baseUom?.name || p?.baseUom?.code || 'Unit'}
                                          </div>
                                        </td>
                                        <td>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <input
                                              type="number"
                                              min="0.001"
                                              step="any"
                                              className="form-input"
                                              style={{ width: '80px', padding: '4px 8px', fontSize: '13px', fontWeight: 700 }}
                                              value={ci.quantity}
                                              onChange={(e) => updateComponentQty(idx, parseFloat(e.target.value) || 0)}
                                            />
                                            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{p?.baseUom?.code || 'pcs'}</span>
                                          </div>
                                        </td>
                                        <td>
                                          <span style={{ fontSize: '13px' }}>Rp {normalPrice.toLocaleString(currencyLocale)}</span>
                                        </td>
                                        <td>
                                          <strong style={{ fontSize: '13px', color: 'var(--text-main)' }}>
                                            Rp {normalSubtotal.toLocaleString(currencyLocale)}
                                          </strong>
                                        </td>
                                        <td style={{ textAlign: 'center' }}>
                                          <button
                                            type="button"
                                            onClick={() => removeComponentFromCombo(idx)}
                                            style={{
                                              background: 'none',
                                              border: 'none',
                                              color: 'var(--color-danger)',
                                              fontSize: '16px',
                                              cursor: 'pointer',
                                              padding: '4px',
                                            }}
                                            title={t('product.deleteComponent')}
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

                            {/* Live Proportional Value Allocation Card */}
                            <div
                              style={{
                                padding: '16px 20px',
                                borderRadius: '10px',
                                backgroundColor: 'var(--bg-surface)',
                                border: '1px solid rgba(147, 51, 234, 0.3)',
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                                <h4 style={{ fontSize: '13px', fontWeight: 700, margin: 0, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  {t('product.proportionalAllocation')}
                                </h4>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                  {t('product.proportionalAllocationDesc')}
                                </span>
                              </div>

                              <div className="grid-3" style={{ gap: '12px', marginBottom: '14px' }}>
                                <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'var(--bg-subtle)' }}>
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>{t('product.totalNormalPrice')}:</span>
                                  <strong style={{ fontSize: '15px', color: 'var(--text-main)' }}>
                                    Rp {comboBreakdown.totalNormalPrice.toLocaleString(currencyLocale)}
                                  </strong>
                                </div>

                                <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'var(--color-info-bg)', border: '1px solid rgba(37, 141, 203, 0.2)' }}>
                                  <span style={{ fontSize: '11px', color: 'var(--brand-ocean)', display: 'block' }}>{t('product.packagePrice')}:</span>
                                  <strong style={{ fontSize: '15px', color: 'var(--brand-ocean)' }}>
                                    Rp {comboBreakdown.packagePrice.toLocaleString(currencyLocale)}
                                  </strong>
                                </div>

                                <div style={{ padding: '10px 14px', borderRadius: '8px', background: comboBreakdown.packageDiscount > 0 ? 'var(--color-success-bg)' : 'var(--bg-subtle)' }}>
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block' }}>{t('product.packageDiscount')}:</span>
                                  <strong style={{ fontSize: '15px', color: comboBreakdown.packageDiscount > 0 ? 'var(--color-success)' : 'var(--text-main)' }}>
                                    Rp {comboBreakdown.packageDiscount.toLocaleString(currencyLocale)} ({comboBreakdown.packageDiscountPercent.toFixed(1)}%)
                                  </strong>
                                </div>
                              </div>

                              {/* Proportional Breakdown Table */}
                              <div style={{ overflowX: 'auto' }}>
                                <table className="data-table" style={{ fontSize: '12px' }}>
                                  <thead>
                                    <tr style={{ backgroundColor: 'var(--bg-subtle)' }}>
                                      <th>{t('product.componentName')}</th>
                                      <th style={{ width: '90px' }}>{t('product.qty')}</th>
                                      <th style={{ width: '130px' }}>{t('product.subtotalNormal')}</th>
                                      <th style={{ width: '110px' }}>{t('product.contributionWeight')}</th>
                                      <th style={{ width: '140px' }}>{t('product.allocatedPackageValue')}</th>
                                      <th style={{ width: '130px' }}>{t('product.estimatedCost')}</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {comboBreakdown.items.map((it) => (
                                      <tr key={it.productId}>
                                        <td><strong>{it.product?.name || it.productId}</strong></td>
                                        <td>{it.quantity} {it.product?.baseUom?.code || 'pcs'}</td>
                                        <td>Rp {it.normalTotal.toLocaleString(currencyLocale)}</td>
                                        <td>
                                          <span className="badge badge-neutral">{it.weightPercent.toFixed(1)}%</span>
                                        </td>
                                        <td>
                                          <strong style={{ color: 'var(--brand-ocean)' }}>
                                            Rp {Math.round(it.allocatedPackageValue).toLocaleString(currencyLocale)}
                                          </strong>
                                        </td>
                                        <td>Rp {it.totalCost.toLocaleString(currencyLocale)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Section 2: Harga & Pajak Master */}
                    <div
                      style={{
                        padding: '20px',
                        borderRadius: '12px',
                        border: '1px solid rgba(37, 141, 203, 0.25)',
                        backgroundColor: 'var(--color-info-bg)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                        <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0, color: 'var(--brand-ocean)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {locale === 'id' ? 'Harga & Pajak Master Perusahaan' : 'Company Master Pricing & Taxes'}
                        </h3>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {locale === 'id' ? "Acuan default untuk seluruh cabang outlet & modul transaksi" : "Default reference for all outlets & transaction modules"}
                        </span>
                      </div>

                      <div className="grid-2" style={{ marginBottom: '16px' }}>
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">{t('product.sellingPrice')} Master (Rp) <span style={{ color: 'var(--color-danger)' }}>*</span></label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            className="form-input"
                            value={formData.baseSellingPrice}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormData((prev) => ({
                                ...prev,
                                baseSellingPrice: val === '' ? '' : (parseFloat(val) || 0),
                              }));
                            }}
                            onFocus={(e) => e.target.select()}
                            placeholder="0"
                            required
                            style={{ fontWeight: 700, fontSize: '15px' }}
                          />
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                            {locale === 'id' ? "Harga jual acuan di kasir POS seluruh outlet." : "Reference selling price at the POS of every outlet."}
                          </span>
                        </div>

                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label">{t('product.purchasePrice')} Master / Estimasi HPP (Rp)</label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            className="form-input"
                            value={formData.basePurchasePrice}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormData((prev) => ({
                                ...prev,
                                basePurchasePrice: val === '' ? '' : (parseFloat(val) || 0),
                              }));
                            }}
                            onFocus={(e) => e.target.select()}
                            placeholder="0"
                            style={{ fontSize: '15px' }}
                          />
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                            {locale === 'id' ? "Estimasi harga beli/pokok pengadaan (PO)." : "Estimated purchase/cost price for procurement (PO)."}
                          </span>
                        </div>
                      </div>

                      {/* Pajak Penjualan & Pajak Pembelian Master */}
                      <div className="grid-2" style={{ gap: '16px' }}>
                        {/* Master Sales Taxes */}
                        <div style={{ backgroundColor: 'var(--bg-surface)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                          <MultiTaxSelectDropdown
                            label={locale === 'id' ? 'Pajak Penjualan Master (Sales)' : 'Master Sales Taxes'}
                            icon="🛒"
                            scope="SALES"
                            taxes={taxes}
                            selectedTaxIds={formData.salesTaxIds}
                            onChange={(ids) => setFormData((prev) => ({ ...prev, salesTaxIds: ids }))}
                            accentColor="var(--brand-ocean)"
                            accentBg="rgba(37, 141, 203, 0.12)"
                            placeholder={locale === 'id' ? 'Pilih Pajak Penjualan (bisa pilih > 1)...' : 'Select Sales Taxes (can select > 1)...'}
                            helperText={locale === 'id' ? 'Pajak yang dikenakan saat produk ini dijual di POS/Penjualan (bisa pilih lebih dari 1).' : 'Taxes applied when sold via POS or Sales Orders (multiple allowed).'}
                          />
                        </div>

                        {/* Master Purchase Taxes */}
                        <div style={{ backgroundColor: 'var(--bg-surface)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                          <MultiTaxSelectDropdown
                            label={locale === 'id' ? 'Pajak Pembelian Master (Purchase)' : 'Master Purchase Taxes'}
                            icon="📦"
                            scope="PURCHASE"
                            taxes={taxes}
                            selectedTaxIds={formData.purchaseTaxIds}
                            onChange={(ids) => setFormData((prev) => ({ ...prev, purchaseTaxIds: ids }))}
                            accentColor="#A16207"
                            accentBg="rgba(234, 179, 8, 0.12)"
                            placeholder={locale === 'id' ? 'Pilih Pajak Pembelian (bisa pilih > 1)...' : 'Select Purchase Taxes (can select > 1)...'}
                            helperText={locale === 'id' ? 'Default pajak saat produk dipesan di PO / Pembelian (bisa pilih lebih dari 1).' : 'Default taxes applied when ordered via PO / Procurement (multiple allowed).'}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Section 3: Kebijakan & Pengaturan Tambahan */}
                    <div
                      style={{
                        padding: '20px',
                        borderRadius: '12px',
                        border: '1px solid var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <h3 style={{ fontSize: '14px', fontWeight: 700, margin: '0 0 16px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {locale === 'id' ? 'Kebijakan Stok & Deskripsi' : 'Stock Policy & Description'}
                      </h3>

                      <div className="grid-3" style={{ marginBottom: '16px', gap: '12px' }}>
                        {/* Kebijakan Stok Minus */}
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label" style={{ fontWeight: 600 }}>
                            {locale === 'id' ? "Kebijakan Stok Minus" : "Negative Stock Policy"}
                          </label>
                          <select
                            className="form-select"
                            value={formData.negativeStockMode}
                            onChange={(e) => setFormData((prev) => ({ ...prev, negativeStockMode: e.target.value as any }))}
                          >
                            <option value="INHERIT">{locale === 'id' ? "Ikuti Pengaturan Umum" : "Follow General Settings"}</option>
                            <option value="ALLOW">{locale === 'id' ? 'Izinkan Stok Minus' : 'Allow Negative Stock'}</option>
                            <option value="BLOCK">{locale === 'id' ? 'Blokir Jika Stok Kurang' : 'Block on Insufficient Stock'}</option>
                          </select>
                        </div>

                        {/* Kebijakan Alokasi Stok (FIFO / FEFO / LIFO) */}
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label" style={{ fontWeight: 600 }}>
                            {t('product.allocationPolicy')}
                          </label>
                          <select
                            className="form-select"
                            value={formData.allocationPolicy}
                            onChange={(e) => setFormData((prev) => ({ ...prev, allocationPolicy: e.target.value }))}
                          >
                            <option value="">{t('allocation.inheritCategory')}</option>
                            <option value="FIFO">{t('allocation.fifoShort')}</option>
                            <option value="FEFO">{t('allocation.fefoShort')}</option>
                            <option value="LIFO">{t('allocation.lifoShort')}</option>
                          </select>
                        </div>

                        {/* Status Aktif Perusahaan */}
                        <div className="form-group" style={{ margin: 0 }}>
                          <label className="form-label" style={{ fontWeight: 600 }}>
                            {locale === 'id' ? "Status Master Produk" : "Product Master Status"}
                          </label>
                          <select
                            className="form-select"
                            value={formData.isActive ? 'ACTIVE' : 'INACTIVE'}
                            onChange={(e) => setFormData((prev) => ({ ...prev, isActive: e.target.value === 'ACTIVE' }))}
                          >
                            <option value="ACTIVE">{locale === 'id' ? 'Aktif (Tersedia)' : 'Active (Available)'}</option>
                            <option value="INACTIVE">{locale === 'id' ? 'Non-Aktif / Arsip' : 'Inactive / Archived'}</option>
                          </select>
                        </div>
                      </div>

                      {/* Sales & PO Availability Checkboxes */}
                      <div
                        style={{
                          padding: '12px 14px',
                          borderRadius: '8px',
                          backgroundColor: 'var(--bg-subtle)',
                          border: '1px solid var(--border-subtle)',
                          marginBottom: '14px',
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                          gap: '12px',
                        }}
                      >
                        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={formData.canBeSold}
                            onChange={(e) => setFormData((prev) => ({ ...prev, canBeSold: e.target.checked }))}
                            style={{ width: '16px', height: '16px', accentColor: 'var(--brand-ocean)', cursor: 'pointer' }}
                          />
                          <div>
                            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                              {locale === 'id' ? 'Dapat Dijual (Can be Sold)' : 'Can be Sold'}
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginTop: '1px' }}>
                              {locale === 'id'
                                ? 'Muncul di Kasir POS dan Pesanan Penjualan (Sales Orders).'
                                : 'Visible in POS cashier and Sales Orders.'}
                            </span>
                          </div>
                        </label>

                        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={formData.canBePurchased}
                            onChange={(e) => setFormData((prev) => ({ ...prev, canBePurchased: e.target.checked }))}
                            style={{ width: '16px', height: '16px', accentColor: 'var(--brand-ocean)', cursor: 'pointer' }}
                          />
                          <div>
                            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                              {locale === 'id' ? 'Dapat Dibeli (Can be Purchased)' : 'Can be Purchased'}
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginTop: '1px' }}>
                              {locale === 'id'
                                ? 'Muncul di Pesanan Pembelian (Purchase Orders / PO) & Penerimaan Barang.'
                                : 'Visible in Purchase Orders (PO) & Goods Receipts.'}
                            </span>
                          </div>
                        </label>
                      </div>

                      {/* Unified Lot & Expiry Tracking Checkbox */}
                      <div
                        style={{
                          padding: '12px 14px',
                          borderRadius: '8px',
                          backgroundColor: 'var(--bg-subtle)',
                          border: '1px solid var(--border-subtle)',
                          marginBottom: '16px',
                        }}
                      >
                        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={formData.isLotTracked}
                            onChange={(e) =>
                              setFormData((prev) => ({
                                ...prev,
                                isLotTracked: e.target.checked,
                                isExpiryTracked: e.target.checked,
                              }))
                            }
                            style={{ width: '16px', height: '16px', accentColor: 'var(--brand-ocean)', cursor: 'pointer' }}
                          />
                          <div>
                            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                              {locale === 'id' ? 'Lacak Lot & Tanggal Kedaluwarsa (Lot & Expiry Tracking)' : 'Lot & Expiry Tracking'}
                            </span>
                            <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'block', marginTop: '2px' }}>
                              {locale === 'id'
                                ? 'Wajibkan pencatatan nomor batch/lot produksi dan tanggal kedaluwarsa pada setiap transaksi masuk dan keluar (alokasi FEFO otomatis).'
                                : 'Mandate batch/lot number and expiration date tracking on all stock movements (automatic FEFO allocation).'}
                            </span>
                          </div>
                        </label>
                      </div>

                      {/* Restaurant, Packaging Fee & Kitchen Shelf-Life Configuration */}
                      <div
                        style={{
                          padding: '16px',
                          borderRadius: '10px',
                          backgroundColor: 'var(--color-warning-bg)',
                          border: '1px solid rgba(245, 158, 11, 0.3)',
                          marginBottom: '16px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                          <h4 style={{ fontSize: '13px', fontWeight: 700, margin: 0, color: 'var(--color-warning-text)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {locale === 'id' ? "Pengaturan Menu Restoran, Kemasan Takeaway & Masa Simpan Dapur (WIP)" : "Restaurant Menu, Takeaway Packaging & Kitchen Shelf Life (WIP)"}
                          </h4>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {locale === 'id' ? "Opsional — aktif pada POS Restoran & Produksi Dapur (MO)" : "Optional — active in Restaurant POS & Kitchen Production (MO)"}
                          </span>
                        </div>

                        <div className="grid-3" style={{ gap: '12px', alignItems: 'start' }}>
                          {/* Is Add-on / Modifier Flag */}
                          <div
                            style={{
                              padding: '10px 12px',
                              borderRadius: '8px',
                              backgroundColor: 'var(--bg-surface)',
                              border: formData.isAddon ? '2px solid #059669' : '1px solid var(--border-subtle)',
                            }}
                          >
                            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer' }}>
                              <input
                                type="checkbox"
                                checked={formData.isAddon}
                                onChange={(e) => setFormData((prev) => ({ ...prev, isAddon: e.target.checked }))}
                                style={{ width: '16px', height: '16px', marginTop: '2px', accentColor: 'var(--color-success-text)', cursor: 'pointer' }}
                              />
                              <div>
                                <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-main)', display: 'block' }}>
                                  Menu Add-on / Topping
                                </span>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'block', marginTop: '2px' }}>
                                  {locale === 'id' ? "Tampil di pilihan ekstra/topping POS Restoran & tetap bisa dijual terpisah." : "Shown as extra/topping option in Restaurant POS & can still be sold separately."}
                                </span>
                              </div>
                            </label>
                          </div>

                          {/* Takeaway Packaging Fee */}
                          <div className="form-group" style={{ margin: 0 }}>
                            <label className="form-label" style={{ fontSize: '12px', fontWeight: 700 }}>
                              {locale === 'id' ? "Biaya Kemasan Takeaway / Porsi (Rp)" : "Takeaway Packaging Fee / Portion (Rp)"}
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="form-input"
                              placeholder="0"
                              value={formData.takeawayPackagingFee}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormData((prev) => ({
                                  ...prev,
                                  takeawayPackagingFee: val === '' ? '' : Math.max(0, parseFloat(val) || 0),
                                }));
                              }}
                              onFocus={(e) => e.target.select()}
                            />
                            <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', display: 'block', marginTop: '3px' }}>
                              {locale === 'id' ? "Otomatis ditambahkan saat Takeaway atau Delivery (BASE_PLUS_TAKEAWAY_FEE)." : "Added automatically for Takeaway or Delivery (BASE_PLUS_TAKEAWAY_FEE)."}
                            </span>
                          </div>

                          {/* Default Shelf-Life Days for WIP Manufacturing */}
                          <div className="form-group" style={{ margin: 0 }}>
                            <label className="form-label" style={{ fontSize: '12px', fontWeight: 700 }}>
                              {locale === 'id' ? "Masa Simpan Produksi Dapur (Hari)" : "Kitchen Production Shelf Life (Days)"}
                              {formData.isExpiryTracked && <span style={{ color: 'var(--color-danger)' }}> *</span>}
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              className="form-input"
                              placeholder={locale === 'id' ? "Contoh: 3 (hari)" : "Example: 3 (days)"}
                              value={formData.shelfLifeDays}
                              onChange={(e) =>
                                setFormData((prev) => ({
                                  ...prev,
                                  shelfLifeDays: e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0),
                                }))
                              }
                            />
                            <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', display: 'block', marginTop: '3px' }}>
                              {locale === 'id' ? "Otomatis mengisi tanggal kedaluwarsa Lot saat selesai diproduksi di MO." : "Auto-fills Lot expiry date when production completes in MO."}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Description */}
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">{t('product.description')}</label>
                        <textarea
                          className="form-textarea"
                          rows={2}
                          placeholder={locale === 'id' ? "Catatan / keterangan spesifikasi produk..." : "Notes / product specification details..."}
                          value={formData.description}
                          onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* TAB 2: PENGATURAN PER OUTLET */}
                {activeModalTab === 'outlets' && (
                  <>
                    {/* Info Notice Box */}
                    <div
                      style={{
                        padding: '12px 16px',
                        borderRadius: '10px',
                        backgroundColor: 'var(--color-info-bg)',
                        border: '1px solid rgba(37, 141, 203, 0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        fontSize: '12px',
                        color: 'var(--text-main)',
                      }}
                    >
                      <div>
                        <strong>{locale === 'id' ? "Petunjuk Pengaturan Outlet:" : "Outlet Settings Guide:"}</strong> {locale === 'id' ? "Kosongkan kolom jika outlet mengikuti pengaturan master default (Harga Jual:" : "Leave fields empty to follow the master default settings (Selling Price:"} <strong>Rp {Number(formData.baseSellingPrice || 0).toLocaleString(currencyLocale)}</strong>{locale === 'id' ? ", Harga Beli:" : ", Purchase Price:"} <strong>Rp {Number(formData.basePurchasePrice || 0).toLocaleString(currencyLocale)}</strong>{locale === 'id' ? ", Pajak:" : ", Tax:"} <strong>{formData.salesTaxIds.length} Sales / {formData.purchaseTaxIds.length} Purchase</strong>). Atur nilai khusus jika cabang memiliki kebijakan tersendiri.
                      </div>
                    </div>

                    {/* Sticky Outlet Selector Bar */}
                    {displayOutlets.length > 0 && (
                      <div
                        style={{
                          position: 'sticky',
                          top: '-20px',
                          zIndex: 10,
                          backgroundColor: 'var(--bg-surface)',
                          paddingTop: '6px',
                          paddingBottom: '12px',
                          borderBottom: '1px solid var(--border-subtle)',
                          boxShadow: '0 4px 12px -4px rgba(0, 0, 0, 0.1)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        {/* Top Row: Quick Dropdown Switcher + Prev/Next buttons */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 300px' }}>
                            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              Pilih Cabang ({displayOutlets.length} Outlet):
                            </label>
                            <select
                              value={selectedOutletTabId}
                              onChange={(e) => setSelectedOutletTabId(e.target.value)}
                              className="form-select"
                              style={{ fontSize: '13px', fontWeight: 700, borderColor: 'var(--brand-ocean)' }}
                            >
                              {displayOutlets.map((ot, idx) => {
                                const opItem = formData.outletPrices.find((p) => p.outletId === ot.id);
                                const hasCustom =
                                  opItem &&
                                  (opItem.sellingPrice !== '' ||
                                    opItem.purchasePrice !== '' ||
                                    opItem.valuationCost !== '' ||
                                    opItem.taxRate !== '' ||
                                    opItem.salesTaxIds !== null ||
                                    opItem.purchaseTaxIds !== null ||
                                    opItem.minStock !== '' ||
                                    opItem.maxStock !== '' ||
                                    opItem.isActive === false);
                                const statusText = opItem?.isActive === false ? (locale === 'id' ? ' [Nonaktif]' : ' [Inactive]') : hasCustom ? ' [Khusus/Override]' : ' [Default Master]';
                                return (
                                  <option key={ot.id} value={ot.id}>
                                    {idx + 1}. {ot.name} ({ot.code}){statusText}
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          {/* Quick Prev / Next Navigation */}
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-xs"
                              disabled={displayOutlets.findIndex((o) => o.id === selectedOutletTabId) <= 0}
                              onClick={() => {
                                const currIdx = displayOutlets.findIndex((o) => o.id === selectedOutletTabId);
                                const prevOutlet = displayOutlets[currIdx - 1];
                                if (currIdx > 0 && prevOutlet) {
                                  setSelectedOutletTabId(prevOutlet.id);
                                }
                              }}
                              title={locale === 'id' ? "Pindah ke outlet sebelumnya" : "Go to previous outlet"}
                            >
                              {locale === 'id' ? "← Outlet Sebelumnya" : "← Previous Outlet"}
                            </button>
                            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', padding: '0 4px' }}>
                              {displayOutlets.findIndex((o) => o.id === selectedOutletTabId) + 1} / {displayOutlets.length}
                            </span>
                            <button
                              type="button"
                              className="btn btn-secondary btn-xs"
                              disabled={displayOutlets.findIndex((o) => o.id === selectedOutletTabId) >= displayOutlets.length - 1}
                              onClick={() => {
                                const currIdx = displayOutlets.findIndex((o) => o.id === selectedOutletTabId);
                                const nextOutlet = displayOutlets[currIdx + 1];
                                if (currIdx < displayOutlets.length - 1 && nextOutlet) {
                                  setSelectedOutletTabId(nextOutlet.id);
                                }
                              }}
                              title={locale === 'id' ? "Pindah ke outlet berikutnya" : "Go to next outlet"}
                            >
                              {locale === 'id' ? "Outlet Berikutnya →" : "Next Outlet →"}
                            </button>
                          </div>
                        </div>

                        {/* Horizontal Pill Bar */}
                        <div
                          style={{
                            display: 'flex',
                            gap: '8px',
                            overflowX: 'auto',
                            paddingBottom: '4px',
                            scrollbarWidth: 'thin',
                          }}
                        >
                          {displayOutlets.map((ot) => {
                            const isSelected = selectedOutletTabId === ot.id;
                            const opItem = formData.outletPrices.find((p) => p.outletId === ot.id);
                            const hasCustomOverride =
                              opItem &&
                              (opItem.sellingPrice !== '' ||
                                opItem.purchasePrice !== '' ||
                                opItem.valuationCost !== '' ||
                                opItem.taxRate !== '' ||
                                opItem.salesTaxIds !== null ||
                                opItem.purchaseTaxIds !== null ||
                                opItem.minStock !== '' ||
                                opItem.maxStock !== '' ||
                                opItem.isActive === false);

                            return (
                              <button
                                key={ot.id}
                                type="button"
                                onClick={() => setSelectedOutletTabId(ot.id)}
                                style={{
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-strong)',
                                  backgroundColor: isSelected ? 'var(--color-info-bg)' : 'var(--bg-subtle)',
                                  color: isSelected ? 'var(--brand-ocean)' : 'var(--text-main)',
                                  fontWeight: isSelected ? 800 : 500,
                                  fontSize: '12px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0,
                                  transition: 'all 0.15s ease',
                                }}
                              >
                                <span>{ot.name}</span>
                                {opItem?.isActive === false ? (
                                  <span style={{ fontSize: '10px', padding: '1px 5px', borderRadius: '6px', backgroundColor: 'var(--color-danger-bg)', color: 'var(--color-danger-text)', fontWeight: 700 }}>
                                    Off
                                  </span>
                                ) : hasCustomOverride ? (
                                  <span style={{ fontSize: '10px', padding: '1px 5px', borderRadius: '6px', backgroundColor: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', fontWeight: 700 }}>
                                    Khusus
                                  </span>
                                ) : (
                                  <span style={{ fontSize: '10px', padding: '1px 5px', borderRadius: '6px', backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}>
                                    Default
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Active Selected Outlet Panel */}
                    {(() => {
                      const currentOutlet = displayOutlets.find((o) => o.id === selectedOutletTabId) || displayOutlets[0];
                      const currentOutletId = currentOutlet?.id || selectedOutletTabId;
                      const currentPriceIndex = formData.outletPrices.findIndex((p) => p.outletId === currentOutletId);
                      const op = formData.outletPrices[currentPriceIndex] || {
                        outletId: currentOutletId,
                        outletName: currentOutlet?.name || 'Outlet',
                        outletCode: currentOutlet?.code || '',
                        sellingPrice: '',
                        purchasePrice: '',
                        valuationCost: '',
                        taxRate: '',
                        salesTaxIds: null,
                        purchaseTaxIds: null,
                        minStock: '',
                        maxStock: '',
                        isActive: true,
                      };

                      const updateCurrentOutletField = (field: keyof OutletPriceFormItem, value: any) => {
                        setFormData((prev) => {
                          const exists = prev.outletPrices.some((p) => p.outletId === currentOutletId);
                          if (exists) {
                            return {
                              ...prev,
                              outletPrices: prev.outletPrices.map((p) =>
                                p.outletId === currentOutletId ? { ...p, [field]: value } : p,
                              ),
                            };
                          }
                          return {
                            ...prev,
                            outletPrices: [
                              ...prev.outletPrices,
                              {
                                outletId: currentOutletId,
                                outletName: currentOutlet?.name || '',
                                outletCode: currentOutlet?.code || '',
                                sellingPrice: '',
                                purchasePrice: '',
                                valuationCost: '',
                                taxRate: '',
                                salesTaxIds: null,
                                purchaseTaxIds: null,
                                minStock: '',
                                maxStock: '',
                                isActive: true,
                                [field]: value,
                              },
                            ],
                          };
                        });
                      };

                      return (
                        <div
                          style={{
                            borderRadius: '12px',
                            border: '1px solid var(--border-subtle)',
                            backgroundColor: 'var(--bg-surface)',
                          }}
                        >
                          {/* Outlet Top Bar */}
                          <div
                            style={{
                              padding: '14px 18px',
                              backgroundColor: 'var(--bg-subtle)',
                              borderBottom: '1px solid var(--border-subtle)',
                              borderTopLeftRadius: '11px',
                              borderTopRightRadius: '11px',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: '12px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                              <div>
                                <strong style={{ fontSize: '14px', color: 'var(--text-main)', display: 'block' }}>
                                  {currentOutlet?.name} ({currentOutlet?.code})
                                </strong>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                  Acuan Master: Jual <strong>Rp {Number(formData.baseSellingPrice || 0).toLocaleString(currencyLocale)}</strong> | Beli <strong>Rp {Number(formData.basePurchasePrice || 0).toLocaleString(currencyLocale)}</strong>
                                </span>
                              </div>

                              {/* Active per Outlet Toggle */}
                              <label
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  padding: '4px 12px',
                                  borderRadius: '20px',
                                  backgroundColor: op.isActive ? 'rgba(34, 197, 94, 0.12)' : 'var(--color-danger-bg)',
                                  border: op.isActive ? '1px solid rgba(34, 197, 94, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                                  cursor: 'pointer',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  color: op.isActive ? '#166534' : 'var(--color-danger-text)',
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={op.isActive}
                                  onChange={(e) => updateCurrentOutletField('isActive', e.target.checked)}
                                  style={{ cursor: 'pointer' }}
                                />
                                {op.isActive ? (locale === 'id' ? 'Aktif di Outlet Ini' : 'Active at This Outlet') : (locale === 'id' ? 'Non-Aktif di Outlet Ini' : 'Inactive at This Outlet')}
                              </label>

                              {/* 86 / Sold Out per Outlet Toggle */}
                              <label
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  padding: '4px 12px',
                                  borderRadius: '20px',
                                  backgroundColor: op.isSoldOut ? 'var(--color-danger-bg)' : 'var(--bg-surface)',
                                  border: op.isSoldOut ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid var(--border-subtle)',
                                  cursor: 'pointer',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  color: op.isSoldOut ? 'var(--color-danger-text)' : 'var(--text-muted)',
                                }}
                                title={locale === 'id' ? "Tandai 86 / Habis sementara di outlet ini tanpa menonaktifkan produk permanen" : "Mark as 86 / temporarily sold out at this outlet without deactivating the product"}
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(op.isSoldOut)}
                                  onChange={(e) => updateCurrentOutletField('isSoldOut', e.target.checked)}
                                  style={{ cursor: 'pointer', accentColor: 'var(--color-danger)' }}
                                />
                                {op.isSoldOut ? (locale === 'id' ? 'Status: 86 / Habis di Outlet Ini' : 'Status: 86 / Sold Out at This Outlet') : (locale === 'id' ? 'Tersedia (Tidak 86)' : 'Available (Not 86)')}
                              </label>
                            </div>

                            {/* Top Quick Actions */}
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-xs"
                                style={{ fontSize: '11px', padding: '5px 10px', gap: '4px' }}
                                onClick={() => {
                                  updateCurrentOutletField('sellingPrice', formData.baseSellingPrice);
                                  updateCurrentOutletField('purchasePrice', formData.basePurchasePrice);
                                }}
                                title={locale === 'id' ? "Salin angka harga jual & beli master ke isian outlet ini" : "Copy master selling & purchase prices into this outlet"}
                              >
                                {locale === 'id' ? "Salin Harga Master" : "Copy Master Prices"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                style={{ fontSize: '11px', padding: '5px 10px', gap: '4px' }}
                                onClick={() => {
                                  updateCurrentOutletField('sellingPrice', '');
                                  updateCurrentOutletField('purchasePrice', '');
                                  updateCurrentOutletField('valuationCost', '');
                                  updateCurrentOutletField('taxRate', '');
                                  updateCurrentOutletField('salesTaxIds', null);
                                  updateCurrentOutletField('purchaseTaxIds', null);
                                  updateCurrentOutletField('minStock', '');
                                  updateCurrentOutletField('maxStock', '');
                                }}
                                title={locale === 'id' ? "Kosongkan nilai agar otomatis mengikuti harga & pajak master" : "Clear values to automatically follow master price & tax"}
                              >
                                Reset ke Default Master
                              </button>
                            </div>
                          </div>

                          {/* Fields Sections Grid */}
                          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            {/* Sub-Card 1: Kebijakan Harga & Valuasi */}
                            <div
                              style={{
                                padding: '16px',
                                borderRadius: '10px',
                                backgroundColor: 'var(--bg-subtle)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--brand-ocean)', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                {locale === 'id' ? 'Kebijakan Harga Jual & Valuasi Outlet' : 'Outlet Pricing & Valuation Policy'}
                              </div>

                              <div className="grid-2" style={{ marginBottom: '14px' }}>
                                {/* Harga Jual Outlet */}
                                <div className="form-group" style={{ margin: 0 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                                    <label className="form-label" style={{ fontSize: '12px', margin: 0, fontWeight: 700, color: 'var(--text-main)' }}>
                                      {locale === 'id' ? "Harga Jual Outlet (Rp)" : "Outlet Selling Price (Rp)"}
                                    </label>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-xs"
                                      style={{ fontSize: '11px', padding: '2px 8px', color: 'var(--brand-ocean)', fontWeight: 600 }}
                                      onClick={() => updateCurrentOutletField('sellingPrice', formData.baseSellingPrice)}
                                      title={locale === 'id' ? "Salin harga jual master ke field ini" : "Copy master selling price into this field"}
                                    >
                                      {locale === 'id' ? "Salin dari Master" : "Copy from Master"}
                                    </button>
                                  </div>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    className="form-input"
                                    placeholder={`Default Master: Rp ${Number(formData.baseSellingPrice || 0).toLocaleString(currencyLocale)}`}
                                    value={op.sellingPrice}
                                    onChange={(e) => updateCurrentOutletField('sellingPrice', e.target.value === '' ? '' : parseFloat(e.target.value))}
                                    style={{ fontWeight: op.sellingPrice !== '' ? 700 : 400 }}
                                  />
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                                    {op.sellingPrice === '' ? 'Otomatis mengikuti harga jual master' : (locale === 'id' ? 'Harga jual khusus transaksi di outlet ini (POS)' : 'Outlet-specific selling price (POS)')}
                                  </span>
                                </div>

                                {/* Harga Beli Outlet */}
                                <div className="form-group" style={{ margin: 0 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                                    <label className="form-label" style={{ fontSize: '12px', margin: 0, fontWeight: 700, color: 'var(--text-main)' }}>
                                      {locale === 'id' ? "Harga Beli / Biaya PO Outlet (Rp)" : "Outlet Purchase Price / PO Cost (Rp)"}
                                    </label>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-xs"
                                      style={{ fontSize: '11px', padding: '2px 8px', color: 'var(--brand-ocean)', fontWeight: 600 }}
                                      onClick={() => updateCurrentOutletField('purchasePrice', formData.basePurchasePrice)}
                                      title={locale === 'id' ? "Salin harga beli master ke field ini" : "Copy master purchase price into this field"}
                                    >
                                      {locale === 'id' ? "Salin dari Master" : "Copy from Master"}
                                    </button>
                                  </div>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    className="form-input"
                                    placeholder={`Default Master: Rp ${Number(formData.basePurchasePrice || 0).toLocaleString(currencyLocale)}`}
                                    value={op.purchasePrice}
                                    onChange={(e) => updateCurrentOutletField('purchasePrice', e.target.value === '' ? '' : parseFloat(e.target.value))}
                                    style={{ fontWeight: op.purchasePrice !== '' ? 700 : 400 }}
                                  />
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                                    {op.purchasePrice === '' ? 'Otomatis mengikuti harga beli master' : (locale === 'id' ? 'Harga beli khusus pesanan pengadaan (PO) outlet ini' : 'Outlet-specific purchase price (PO)')}
                                  </span>
                                </div>
                              </div>

                              {/* Nilai Valuasi HPP */}
                              <div className="form-group" style={{ margin: 0 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                                  <label className="form-label" style={{ fontSize: '12px', margin: 0, fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                    {locale === 'id' ? "Nilai Valuasi HPP Outlet (Rp)" : "Outlet COGS Valuation (Rp)"}
                                  </label>
                                  {editingId && (
                                    <button
                                      type="button"
                                      className="btn btn-primary-outline btn-xs"
                                      style={{ fontSize: '11px', padding: '2px 8px', fontWeight: 600 }}
                                      onClick={() => openValuationAdjustModal(currentOutletId, op.valuationCost)}
                                      title={locale === 'id' ? "Lakukan penyesuaian nilai valuasi dengan pencatatan mutasi stok" : "Adjust valuation with a recorded stock movement"}
                                    >
                                      Sesuaikan Valuasi
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="form-input"
                                  placeholder={locale === 'id' ? "Rp 0 (Belum ada valuasi/mutasi aktual)" : "Rp 0 (No valuation/actual movement yet)"}
                                  value={op.valuationCost}
                                  onChange={(e) => updateCurrentOutletField('valuationCost', e.target.value === '' ? '' : parseFloat(e.target.value))}
                                />
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                                  {locale === 'id' ? "Nilai HPP unit persediaan aktual dari transaksi/penerimaan barang (tidak ada nilai default)." : "Actual unit COGS from transactions/goods receipts (no default value)."}
                                </span>
                              </div>
                            </div>

                            {/* Sub-Card 2: Kontrol Persediaan & Pajak Outlet */}
                            <div
                              style={{
                                padding: '16px',
                                borderRadius: '10px',
                                backgroundColor: 'var(--bg-subtle)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                {locale === 'id' ? "Kontrol Persediaan & Pajak Outlet" : "Outlet Inventory & Tax Control"}
                              </div>

                              <div className="grid-2" style={{ marginBottom: '16px' }}>
                                {/* Min Stock */}
                                <div className="form-group" style={{ margin: 0 }}>
                                  <label className="form-label" style={{ fontSize: '12px', marginBottom: '4px', fontWeight: 700, color: 'var(--text-main)' }}>
                                    {locale === 'id' ? "Min Stok / Batas Reorder Outlet" : "Outlet Min Stock / Reorder Point"}
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    className="form-input"
                                    placeholder={locale === 'id' ? "0 (Tanpa batas)" : "0 (No limit)"}
                                    value={op.minStock}
                                    onChange={(e) => updateCurrentOutletField('minStock', e.target.value === '' ? '' : parseFloat(e.target.value))}
                                  />
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                                    {locale === 'id' ? "Peringatan saat saldo stok cabang berada di bawah batas ini." : "Warn when outlet stock falls below this limit."}
                                  </span>
                                </div>

                                {/* Max Stock */}
                                <div className="form-group" style={{ margin: 0 }}>
                                  <label className="form-label" style={{ fontSize: '12px', marginBottom: '4px', fontWeight: 700, color: 'var(--text-main)' }}>
                                    {locale === 'id' ? "Max Kapasitas Stok Outlet" : "Outlet Max Stock Capacity"}
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    className="form-input"
                                    placeholder={locale === 'id' ? "0 (Tidak terbatas)" : "0 (Unlimited)"}
                                    value={op.maxStock}
                                    onChange={(e) => updateCurrentOutletField('maxStock', e.target.value === '' ? '' : parseFloat(e.target.value))}
                                  />
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                                    {locale === 'id' ? "Batas maksimal kapasitas penyimpanan persediaan di cabang ini." : "Maximum inventory storage capacity at this outlet."}
                                  </span>
                                </div>
                              </div>

                              {/* Pajak Khusus Outlet (Sales & Purchase) */}
                              <div className="grid-2" style={{ gap: '14px' }}>
                                {/* Outlet Sales Taxes */}
                                <div style={{ backgroundColor: 'var(--bg-surface)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                    <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                      {locale === 'id' ? "Pajak Penjualan Outlet" : "Outlet Sales Tax"}
                                    </label>
                                    {op.salesTaxIds === null ? (
                                      <button
                                        type="button"
                                        onClick={() => updateCurrentOutletField('salesTaxIds', [...formData.salesTaxIds])}
                                        className="btn btn-primary-outline btn-xs"
                                        style={{ fontSize: '11px', padding: '2px 8px', fontWeight: 600 }}
                                      >
                                        {locale === 'id' ? 'Kustomisasi' : 'Customize'}
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => updateCurrentOutletField('salesTaxIds', null)}
                                        className="btn btn-ghost btn-xs"
                                        style={{ fontSize: '11px', color: 'var(--text-muted)' }}
                                      >
                                        {locale === 'id' ? 'Ikuti Master' : 'Follow Master'}
                                      </button>
                                    )}
                                  </div>
                                  {op.salesTaxIds === null ? (
                                    <div style={{ fontSize: '11px', color: 'var(--brand-ocean)', backgroundColor: 'var(--bg-subtle)', padding: '8px 10px', borderRadius: '6px' }}>
                                      <strong>{locale === 'id' ? 'Mengikuti Master:' : 'Following Master:'}</strong>{' '}
                                      {formData.salesTaxIds.length > 0
                                        ? taxes
                                            .filter((t) => formData.salesTaxIds.includes(t.id))
                                            .map((t) => `${t.name} (${t.rate}%)`)
                                            .join(', ')
                                        : (locale === 'id' ? 'Tanpa Pajak' : 'No Tax')}
                                    </div>
                                  ) : (
                                    <MultiTaxSelectDropdown
                                      scope="SALES"
                                      taxes={taxes}
                                      selectedTaxIds={op.salesTaxIds || []}
                                      onChange={(ids) => updateCurrentOutletField('salesTaxIds', ids)}
                                      accentColor="var(--brand-ocean)"
                                      accentBg="rgba(37, 141, 203, 0.12)"
                                      placeholder={locale === 'id' ? 'Pilih Pajak Penjualan Outlet...' : 'Select Outlet Sales Taxes...'}
                                      helperText={locale === 'id' ? 'Pajak khusus penjualan di outlet ini (bisa > 1).' : 'Specific sales taxes for this outlet (can select > 1).'}
                                    />
                                  )}
                                </div>

                                {/* Outlet Purchase Taxes */}
                                <div style={{ backgroundColor: 'var(--bg-surface)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                    <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                      {locale === 'id' ? 'Pajak Pembelian Outlet' : 'Outlet Purchase Taxes'}
                                    </label>
                                    {op.purchaseTaxIds === null ? (
                                      <button
                                        type="button"
                                        onClick={() => updateCurrentOutletField('purchaseTaxIds', [...formData.purchaseTaxIds])}
                                        className="btn btn-primary-outline btn-xs"
                                        style={{ fontSize: '11px', padding: '2px 8px', fontWeight: 600, color: 'var(--color-warning-text)', borderColor: 'var(--color-warning)' }}
                                      >
                                        Kustomisasi
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => updateCurrentOutletField('purchaseTaxIds', null)}
                                        className="btn btn-ghost btn-xs"
                                        style={{ fontSize: '11px', color: 'var(--text-muted)' }}
                                      >
                                        Ikuti Master
                                      </button>
                                    )}
                                  </div>
                                  {op.purchaseTaxIds === null ? (
                                    <div style={{ fontSize: '11px', color: 'var(--color-warning-text)', backgroundColor: 'var(--bg-subtle)', padding: '8px 10px', borderRadius: '6px' }}>
                                      <strong>Mengikuti Master:</strong>{' '}
                                      {formData.purchaseTaxIds.length > 0
                                        ? taxes
                                            .filter((t) => formData.purchaseTaxIds.includes(t.id))
                                            .map((t) => `${t.name} (${t.rate}%)`)
                                            .join(', ')
                                        : 'Tanpa Pajak'}
                                    </div>
                                  ) : (
                                    <MultiTaxSelectDropdown
                                      scope="PURCHASE"
                                      taxes={taxes}
                                      selectedTaxIds={op.purchaseTaxIds || []}
                                      onChange={(ids) => updateCurrentOutletField('purchaseTaxIds', ids)}
                                      accentColor="#A16207"
                                      accentBg="rgba(234, 179, 8, 0.12)"
                                      placeholder={locale === 'id' ? 'Pilih Pajak Pembelian Outlet...' : 'Select Outlet Purchase Taxes...'}
                                      helperText={locale === 'id' ? 'Pajak khusus pengadaan di outlet ini (bisa > 1).' : 'Specific purchase taxes for this outlet (can select > 1).'}
                                    />
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}

                {/* TAB 3: ATRIBUT & VARIAN PRODUK */}
                {activeModalTab === 'variants' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    {/* Toggle Section */}
                    <div
                      style={{
                        padding: '18px 20px',
                        borderRadius: '12px',
                        backgroundColor: formData.hasVariants ? 'var(--color-info-bg)' : 'var(--bg-subtle)',
                        border: formData.hasVariants ? '1px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '16px',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        <div>
                          <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)' }}>
                            {locale === 'id' ? "Produk ini memiliki beberapa varian (Ukuran, Warna, dll.)" : "This product has multiple variants (Size, Color, etc.)"}
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {locale === 'id' ? "Aktifkan untuk memilih dimensi atribut dan menentukan penyesuaian harga (+/-). Sistem akan mengkalkulasi matriks kombinasi secara otomatis." : "Enable to choose attribute dimensions and set price adjustments (+/-). The system calculates the combination matrix automatically."}
                          </div>
                        </div>
                      </div>

                      <label style={{ position: 'relative', display: 'inline-block', width: '48px', height: '26px', flexShrink: 0, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={formData.hasVariants}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setFormData((prev) => ({
                              ...prev,
                              hasVariants: checked,
                              attributeLines: checked && prev.attributeLines.length === 0 && attributes.length > 0
                                ? [{ attributeId: attributes[0].id, values: [] }]
                                : prev.attributeLines,
                            }));
                          }}
                          style={{ opacity: 0, width: 0, height: 0 }}
                        />
                        <span
                          style={{
                            position: 'absolute',
                            cursor: 'pointer',
                            inset: 0,
                            backgroundColor: formData.hasVariants ? 'var(--brand-ocean)' : 'var(--border-strong)',
                            borderRadius: '26px',
                            transition: 'all 0.2s ease',
                          }}
                        >
                          <span
                            style={{
                              position: 'absolute',
                              content: '""',
                              height: '20px',
                              width: '20px',
                              left: formData.hasVariants ? '25px' : '3px',
                              bottom: '3px',
                              backgroundColor: 'var(--text-inverse, #ffffff)',
                              borderRadius: '50%',
                              transition: 'all 0.2s ease',
                              boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                            }}
                          />
                        </span>
                      </label>
                    </div>

                    {formData.hasVariants && (
                      <>
                        {/* Attribute Lines Builder Card */}
                        <div
                          style={{
                            padding: '20px',
                            borderRadius: '12px',
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                            <div>
                              <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                                {locale === 'id' ? "Dimensi Atribut & Nilai Opsi" : "Attribute Dimensions & Option Values"}
                              </h3>
                              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                                {locale === 'id' ? "Pilih atribut master, klik nilai untuk memilihnya, dan masukkan (+/-) harga jika varian tersebut berbeda dari harga dasar." : "Select a master attribute, click values to choose them, and enter a (+/-) price if that variant differs from the base price."}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={handleAddAttributeLine}
                              className="btn btn-secondary btn-sm"
                              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                            >
                              <span>{locale === 'id' ? "Tambah Dimensi Atribut" : "Add Attribute Dimension"}</span>
                            </button>
                          </div>

                          {formData.attributeLines.length === 0 ? (
                            <div style={{ padding: '24px', textAlign: 'center', background: 'var(--bg-card)', borderRadius: '8px', border: '1px dashed var(--border-subtle)', color: 'var(--text-muted)', fontSize: '13px' }}>
                              Belum ada atribut varian yang dipilih. Klik tombol <strong>{locale === 'id' ? "+ Tambah Dimensi Atribut" : "+ Add Attribute Dimension"}</strong> di atas untuk menambahkan (contoh: Ukuran atau Warna).
                            </div>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                              {formData.attributeLines.map((line, lineIdx) => {
                                const selectedAttr = attributes.find((a) => a.id === line.attributeId);
                                return (
                                  <div
                                    key={lineIdx}
                                    style={{
                                      padding: '16px',
                                      borderRadius: '10px',
                                      backgroundColor: 'var(--bg-card)',
                                      border: '1px solid var(--border-subtle)',
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '12px' }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 260px' }}>
                                        <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', whiteSpace: 'nowrap' }}>
                                          {locale === 'id' ? "Dimensi Atribut:" : "Attribute Dimension:"}
                                        </label>
                                        <select
                                          className="form-select"
                                          value={line.attributeId}
                                          onChange={(e) => {
                                            const newAttrId = e.target.value;
                                            setFormData((prev) => {
                                              const updated = [...prev.attributeLines];
                                              updated[lineIdx] = { attributeId: newAttrId, values: [] };
                                              return { ...prev, attributeLines: updated };
                                            });
                                          }}
                                          style={{ fontSize: '13px', fontWeight: 700, borderColor: 'var(--brand-ocean)' }}
                                        >
                                          {attributes.map((a) => {
                                            const dtLabel = a.displayType === 'SELECT' ? 'Dropdown' : a.displayType === 'RADIO' ? 'Radio' : a.displayType === 'COLOR' ? 'Warna' : 'Tombol';
                                            return (
                                              <option key={a.id} value={a.id}>
                                                {a.name} ({a.code}) — {dtLabel}
                                              </option>
                                            );
                                          })}
                                        </select>
                                        {selectedAttr && (
                                          <span
                                            style={{
                                              fontSize: '11px',
                                              padding: '4px 8px',
                                              borderRadius: '6px',
                                              backgroundColor: 'var(--bg-subtle)',
                                              border: '1px solid var(--border-subtle)',
                                              color: 'var(--text-muted)',
                                              whiteSpace: 'nowrap',
                                            }}
                                          >
                                            Tipe Tampilan: <strong>{selectedAttr.displayType === 'SELECT' ? 'Dropdown' : selectedAttr.displayType === 'RADIO' ? 'Radio' : selectedAttr.displayType === 'COLOR' ? 'Warna' : 'Tombol'}</strong>
                                          </span>
                                        )}
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => handleRemoveAttributeLine(lineIdx)}
                                        className="btn btn-ghost btn-sm"
                                        style={{ color: 'var(--color-danger)', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                                        title={locale === 'id' ? "Hapus baris atribut" : "Remove attribute row"}
                                      >
                                        <span>{locale === 'id' ? "Hapus Dimensi" : "Remove Dimension"}</span>
                                      </button>
                                    </div>

                                    {/* Attribute Values Selection Chips */}
                                    <div style={{ marginTop: '8px' }}>
                                      <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase' }}>
                                        {locale === 'id' ? "Pilih Nilai yang Tersedia untuk Produk Ini:" : "Select Values Available for This Product:"}
                                      </div>

                                      {selectedAttr?.values && selectedAttr.values.length > 0 ? (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                                          {selectedAttr.values.map((val: any) => {
                                            const isSelected = line.values.some((v) => v.attributeValueId === val.id);
                                            const lineVal = line.values.find((v) => v.attributeValueId === val.id);

                                            return (
                                              <div
                                                key={val.id}
                                                style={{
                                                  display: 'inline-flex',
                                                  flexDirection: 'column',
                                                  gap: '6px',
                                                  padding: '8px 12px',
                                                  borderRadius: '8px',
                                                  backgroundColor: isSelected ? 'var(--color-info-bg)' : 'var(--bg-surface)',
                                                  border: isSelected ? '2px solid var(--brand-ocean)' : '1px solid var(--border-subtle)',
                                                  transition: 'all 0.15s ease',
                                                }}
                                              >
                                                <div
                                                  onClick={() => handleToggleAttributeValue(lineIdx, val.id)}
                                                  style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '8px',
                                                    cursor: 'pointer',
                                                    userSelect: 'none',
                                                  }}
                                                >
                                                  <input
                                                    type="checkbox"
                                                    checked={isSelected}
                                                    onChange={() => {}}
                                                    style={{ cursor: 'pointer', width: '14px', height: '14px' }}
                                                  />
                                                  {val.colorHex && (
                                                    <span
                                                      style={{
                                                        width: '14px',
                                                        height: '14px',
                                                        borderRadius: '50%',
                                                        backgroundColor: val.colorHex,
                                                        border: '1px solid rgba(0,0,0,0.2)',
                                                        display: 'inline-block',
                                                      }}
                                                    />
                                                  )}
                                                  <span style={{ fontSize: '13px', fontWeight: isSelected ? 700 : 500, color: 'var(--text-main)' }}>
                                                    {val.name}
                                                  </span>
                                                  {val.code && val.code !== val.name && (
                                                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                                                      ({val.code})
                                                    </span>
                                                  )}
                                                </div>

                                                {isSelected && (
                                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                                                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>
                                                      +/- Rp:
                                                    </span>
                                                    <input
                                                      type="number"
                                                      placeholder="0"
                                                      value={lineVal?.priceExtra !== undefined && lineVal?.priceExtra !== null ? lineVal.priceExtra : ''}
                                                      onChange={(e) =>
                                                        handleUpdateValuePriceExtra(lineIdx, val.id, e.target.value === '' ? '' : (parseFloat(e.target.value) || 0))
                                                      }
                                                      onFocus={(e) => e.target.select()}
                                                      style={{
                                                        width: '84px',
                                                        padding: '3px 6px',
                                                        borderRadius: '4px',
                                                        border: '1px solid var(--border-subtle)',
                                                        backgroundColor: 'var(--bg-surface)',
                                                        fontSize: '11px',
                                                        fontWeight: 700,
                                                        color: (lineVal?.priceExtra || 0) > 0 ? 'var(--color-success)' : (lineVal?.priceExtra || 0) < 0 ? 'var(--color-danger)' : 'var(--text-main)',
                                                      }}
                                                      title={locale === 'id' ? "Penambahan/Pengurangan Harga (contoh: 1000 atau -500)" : "Price Increase/Decrease (e.g. 1000 or -500)"}
                                                    />
                                                  </div>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      ) : (
                                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                          {locale === 'id' ? "Atribut ini belum memiliki nilai terdaftar. Buka Master Atribut untuk menambahkan nilai opsi." : "This attribute has no values yet. Open Attribute Master to add option values."}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Live Cartesian Matrix Preview Table */}
                        <div
                          style={{
                            padding: '20px',
                            borderRadius: '12px',
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                            <div>
                              <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                                Pratinjau Matriks Kombinasi Varian ({matrixCombinations.length} Varian Dihasilkan)
                              </h3>
                              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                                Kombinasi ini dihitung secara otomatis (perkalian silang nilai atribut) terhadap harga dasar <strong>Rp {Number(formData.baseSellingPrice || 0).toLocaleString(currencyLocale)}</strong>.
                              </p>
                            </div>

                            {editingId && (
                              <Link
                                href={`/catalog/variants?productId=${editingId}`}
                                target="_blank"
                                className="btn btn-secondary btn-xs"
                                style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
                              >
                                <span>{locale === 'id' ? "Buka Menu Varian Produk" : "Open Product Variants Menu"}</span>
                              </Link>
                            )}
                          </div>

                          {matrixCombinations.length === 0 ? (
                            <div style={{ padding: '24px', textAlign: 'center', background: 'var(--bg-subtle)', borderRadius: '8px', color: 'var(--text-muted)', fontSize: '13px' }}>
                              {locale === 'id' ? "Belum ada kombinasi varian yang terbentuk. Pastikan setiap baris dimensi atribut memiliki minimal 1 nilai yang dicentang." : "No variant combinations yet. Make sure every attribute dimension row has at least 1 value checked."}
                            </div>
                          ) : (
                            <div style={{ overflowX: 'auto', border: '1px solid var(--border-subtle)', borderRadius: '8px' }}>
                              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12px' }}>
                                <thead>
                                  <tr style={{ backgroundColor: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-subtle)' }}>
                                    <th style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--text-muted)', width: '36px' }}>#</th>
                                    <th style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--text-muted)' }}>{locale === 'id' ? 'Kombinasi Opsi Varian' : 'Variant Combination'}</th>
                                    <th style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--text-muted)' }}>{locale === 'id' ? 'SKU & Barcode Otomatis' : 'Auto SKU & Barcode'}</th>
                                    <th style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'right' }}>{locale === 'id' ? 'Penyesuaian (+/-)' : 'Adjustment (+/-)'}</th>
                                    <th style={{ padding: '10px 14px', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'right' }}>{locale === 'id' ? 'Harga Jual Final' : 'Final Selling Price'}</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {matrixCombinations.map((m, idx) => (
                                    <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                                      <td style={{ padding: '10px 14px', color: 'var(--text-muted)' }}>{idx + 1}</td>
                                      <td style={{ padding: '10px 14px' }}>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                          {m.comb.map((c, cIdx) => (
                                            <span
                                              key={cIdx}
                                              style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '5px',
                                                padding: '2px 8px',
                                                borderRadius: '6px',
                                                fontSize: '11px',
                                                backgroundColor: 'var(--color-info-bg)',
                                                border: '1px solid rgba(37, 141, 203, 0.25)',
                                                color: 'var(--brand-ocean)',
                                                fontWeight: 600,
                                              }}
                                            >
                                              {c.colorHex && (
                                                <span
                                                  style={{
                                                    width: '8px',
                                                    height: '8px',
                                                    borderRadius: '50%',
                                                    backgroundColor: c.colorHex,
                                                    display: 'inline-block',
                                                  }}
                                                />
                                              )}
                                              <span>{c.attrName}: <strong>{c.valName}</strong></span>
                                            </span>
                                          ))}
                                        </div>
                                      </td>
                                      <td style={{ padding: '10px 14px' }}>
                                        <div style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--brand-ocean)', fontSize: '12px' }}>
                                          {m.sku}
                                        </div>
                                        <div style={{ fontFamily: 'monospace', fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                          {m.barcode}
                                        </div>
                                      </td>
                                      <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700 }}>
                                        <span
                                          style={{
                                            color: m.totalExtra > 0 ? 'var(--color-success)' : m.totalExtra < 0 ? 'var(--color-danger)' : 'var(--text-muted)',
                                          }}
                                        >
                                          {m.totalExtra > 0 ? `+Rp ${m.totalExtra.toLocaleString(currencyLocale)}` : m.totalExtra < 0 ? `-Rp ${Math.abs(m.totalExtra).toLocaleString(currencyLocale)}` : 'Rp 0'}
                                        </span>
                                      </td>
                                      <td style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700, color: 'var(--text-main)', fontSize: '13px' }}>
                                        Rp {m.finalPrice.toLocaleString(currencyLocale)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          <div style={{ marginTop: '14px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: 'var(--text-muted)' }}>
                            <span>
                              {locale === 'id' ? 'Kombinasi varian di atas akan otomatis disimpan dan di-sinkronisasikan saat Anda menekan tombol ' : 'The variant combinations above will be automatically saved when you click '}<strong>{locale === 'id' ? 'Simpan' : 'Save'}</strong>.{locale === 'id' ? ' Barcode khusus dan foto individual tiap varian dapat diatur kapan saja di menu Varian Produk.' : ' Custom barcodes and photos for each variant can be managed anytime in Product Variants.'}
                            </span>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Modal Sticky Footer */}
              <div
                style={{
                  flexShrink: 0,
                  padding: '14px 24px',
                  borderTop: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--bg-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div>
                  {activeModalTab === 'master' && (
                    <button
                      type="button"
                      onClick={() => setActiveModalTab('outlets')}
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: '13px' }}
                    >
                      {locale === 'id' ? "Lanjut ke Pengaturan Outlet →" : "Continue to Outlet Settings →"}
                    </button>
                  )}
                  {activeModalTab === 'outlets' && (
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setActiveModalTab('master')}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '13px' }}
                      >
                        {locale === 'id' ? "← Kembali ke Master" : "← Back to Master"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveModalTab('variants')}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '13px' }}
                      >
                        {locale === 'id' ? "Lanjut ke Atribut & Varian →" : "Continue to Attributes & Variants →"}
                      </button>
                    </div>
                  )}
                  {activeModalTab === 'variants' && (
                    <button
                      type="button"
                      onClick={() => setActiveModalTab('outlets')}
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: '13px' }}
                    >
                      {locale === 'id' ? "← Kembali ke Pengaturan Outlet" : "← Back to Outlet Settings"}
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="btn btn-secondary"
                    disabled={isSaving}
                  >
                    {t('common.cancel')}
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={isSaving}>
                    {isSaving ? t('common.loading') : (editingId ? (locale === 'id' ? "Simpan Perubahan" : "Save Changes") : (locale === 'id' ? "Buat Produk" : "Create Product"))}
                  </button>
                </div>
              </div>
        </form>
      </ModalPortal>

      {/* Modal: Adjust Valuation Cost */}
      <ModalPortal isOpen={valAdjustModalOpen} onClose={() => setValAdjustModalOpen(false)} zIndex={1100}>
        <div className="modal-card" style={{ maxWidth: '520px', margin: 'auto' }}>
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                {locale === 'id' ? "Penyesuaian Nilai Valuasi (HPP)" : "Valuation Adjustment (COGS)"}
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Perubahan nilai valuasi akan memperbarui laporan valuasi persediaan dan mencatat mutasi penyesuaian stok." : "Changing the valuation updates the inventory valuation report and records a stock adjustment movement."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setValAdjustModalOpen(false)}
              className="btn btn-ghost btn-sm"
            >
              ✕
            </button>
          </div>

          <div style={{ padding: '16px 0' }}>
            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>
                {locale === 'id' ? "Nilai Valuasi Baru per Unit (Rp) *" : "New Valuation per Unit (Rp) *"}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                className="form-input"
                value={valAdjustCost}
                onChange={(e) => setValAdjustCost(parseFloat(e.target.value) || 0)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>
                {locale === 'id' ? "Alasan Penyesuaian / Catatan" : "Adjustment Reason / Notes"}
              </label>
              <textarea
                className="form-textarea"
                rows={3}
                placeholder={locale === 'id' ? "Contoh: Penyesuaian harga pasar / evaluasi biaya stok akhir periode..." : "Example: Market price adjustment / end-of-period stock cost review..."}
                value={valAdjustReason}
                onChange={(e) => setValAdjustReason(e.target.value)}
              />
            </div>

            <div
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'rgba(37, 99, 235, 0.08)',
                border: '1px solid rgba(37, 99, 235, 0.2)',
                fontSize: '12px',
                color: 'var(--color-primary)',
                lineHeight: 1.5,
              }}
            >
              <strong>{locale === 'id' ? "Catatan Sistem:" : "System Note:"}</strong> {locale === 'id' ? "Sistem akan mencatat riwayat pergerakan stok (Stock Movement) dengan tipe" : "The system will record a stock movement history of type"} <em>ADJUSTMENT_IN</em> {locale === 'id' ? "dan referensi" : "and reference"} <em>VALUATION_ADJUSTMENT</em> agar laporan valuasi dan histori audit terlacak akurat.
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px' }}>
            <button
              type="button"
              onClick={() => setValAdjustModalOpen(false)}
              className="btn btn-secondary"
              disabled={isAdjustingVal}
            >
              {locale === 'id' ? "Batal" : "Cancel"}
            </button>
            <button
              type="button"
              onClick={handleSaveValuationAdjust}
              className="btn btn-primary"
              disabled={isAdjustingVal || valAdjustCost <= 0}
            >
              {isAdjustingVal ? 'Menyimpan...' : (locale === 'id' ? 'Terapkan Penyesuaian' : 'Apply Adjustment')}
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* Modal: Strict Import Products */}
      <ModalPortal isOpen={importModalOpen} onClose={() => setImportModalOpen(false)} zIndex={1100}>
        <div className="modal-card" style={{ margin: 'auto' }}>
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '20px' }}>{t('master.importTitle')}</h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{t('master.importDesc')}</p>
            </div>
            <button
              type="button"
              onClick={() => setImportModalOpen(false)}
              className="btn btn-ghost btn-sm"
            >
              ✕
            </button>
          </div>

          {/* Strict Validation Rule Notice */}
          <div
            style={{
              padding: '14px 16px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--color-warning-bg)',
              border: '1px solid var(--color-warning)',
              color: 'var(--color-warning-text)',
              fontSize: '13px',
              lineHeight: 1.5,
              marginBottom: '18px',
            }}
          >
            <strong>{t('master.importStrictWarning')}</strong>
          </div>

          {/* Template Download Button */}
          <div
            style={{
              padding: '16px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '20px',
            }}
          >
            <div>
              <strong style={{ display: 'block', fontSize: '13px' }}>Template CSV Siap Pakai</strong>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Unduh format kolom resmi RjPOS sebelum mengisi data." : "Download the official RjPOS column format before filling in data."}
              </span>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="btn btn-secondary btn-sm"
            >
              {t('master.downloadTemplate')}
            </button>
          </div>

          {/* Validation Error Box */}
          {importErrors.length > 0 && (
            <div
              style={{
                padding: '14px 16px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-danger-bg)',
                border: '1px solid var(--color-danger)',
                color: 'var(--color-danger)',
                fontSize: '13px',
                marginBottom: '20px',
                maxHeight: '180px',
                overflowY: 'auto',
              }}
            >
              <strong>{t('master.validationErrors')}</strong>
              <ul style={{ paddingLeft: '20px', marginTop: '6px' }}>
                {importErrors.map((err, idx) => (
                  <li key={idx} style={{ marginBottom: '2px' }}>
                    {err}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Success Message */}
          {importSuccessMsg && (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-success-bg)',
                border: '1px solid var(--color-success)',
                color: 'var(--color-success)',
                fontSize: '13px',
                fontWeight: 600,
                marginBottom: '20px',
              }}
            >
              ✓ {importSuccessMsg}
            </div>
          )}

          {/* Upload Form */}
          <form onSubmit={handleImportSubmit}>
            <div className="form-group">
              <label className="form-label">{t('master.selectFile')}</label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                className="form-input"
                required
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px' }}>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="btn btn-secondary"
                disabled={isImporting}
              >
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary" disabled={isImporting || !importFile}>
                {isImporting ? 'Memvalidasi & Mengimpor...' : (locale === 'id' ? 'Mulai Import Produk →' : 'Start Product Import →')}
              </button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Sebaran Stok Produk di Seluruh Gudang */}
      <ModalPortal
        isOpen={!!stockModalProductId}
        onClose={() => {
          setStockModalProductId(null);
          setStockBreakdownData(null);
        }}
        zIndex={1080}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '920px',
            maxHeight: 'calc(100vh - 48px)',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
            overflow: 'hidden',
            margin: 'auto',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            style={{
              flexShrink: 0,
              padding: '16px 24px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--color-info-bg)',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: '20px',
                  color: 'var(--brand-ocean)',
                }}
              >
                📦
              </div>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                  {locale === 'id' ? "Sebaran Stok per Gudang" : "Stock Distribution per Warehouse"}
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {stockBreakdownData ? (
                    <>
                      <strong>{stockBreakdownData.product.name}</strong> • SKU: <code style={{ fontFamily: 'var(--font-mono)' }}>{stockBreakdownData.product.sku}</code> • Satuan: {stockBreakdownData.product.uomName}
                    </>
                  ) : (
                    locale === 'id' ? 'Memuat data saldo stok...' : 'Loading stock balance data...'
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setStockModalProductId(null);
                setStockBreakdownData(null);
              }}
              className="btn btn-ghost btn-sm"
              style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0, display: 'grid', placeItems: 'center' }}
            >
              ✕
            </button>
          </div>

          {/* Body */}
          <div
            style={{
              padding: '20px 24px',
              overflowY: 'auto',
              flex: '1 1 auto',
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            {stockBreakdownLoading ? (
              <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '14px' }}>
                {locale === 'id' ? "Memuat sebaran stok gudang & outlet..." : "Loading warehouse & outlet stock distribution..."}
              </div>
            ) : stockBreakdownData ? (
              <>
                {/* KPI Summary Banner */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                    gap: '12px',
                    background: 'var(--bg-canvas)',
                    padding: '16px',
                    borderRadius: '12px',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>
                      {locale === 'id' ? "Total Stok Fisik (On-Hand)" : "Total Physical Stock (On-Hand)"}
                    </span>
                    <strong style={{ fontSize: '20px', color: stockBreakdownData.totals.qtyOnHand > 0 ? 'var(--text-main)' : 'var(--color-danger)' }}>
                      {stockBreakdownData.totals.qtyOnHand.toLocaleString(currencyLocale)} {stockBreakdownData.product.uomName}
                    </strong>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>
                      Total Terpesan (Reserved)
                    </span>
                    <strong style={{ fontSize: '20px', color: 'var(--color-warning)' }}>
                      {stockBreakdownData.totals.qtyReserved.toLocaleString(currencyLocale)} {stockBreakdownData.product.uomName}
                    </strong>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>
                      Total Siap Jual (Available)
                    </span>
                    <strong style={{ fontSize: '20px', color: stockBreakdownData.totals.qtyAvailable > 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                      {stockBreakdownData.totals.qtyAvailable.toLocaleString(currencyLocale)} {stockBreakdownData.product.uomName}
                    </strong>
                  </div>

                  <div>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>
                      {locale === 'id' ? "Total Nilai Valuasi HPP" : "Total COGS Valuation"}
                    </span>
                    <strong style={{ fontSize: '20px', color: 'var(--brand-ocean)' }}>
                      Rp {Math.round(stockBreakdownData.totals.totalValuation).toLocaleString(currencyLocale)}
                    </strong>
                  </div>
                </div>

                {/* Filter & Warehouse Table */}
                {(() => {
                  const warehousesWithStock = stockBreakdownData.warehouses.filter((wh) => wh.qtyOnHand > 0 || wh.qtyReserved > 0);
                  const displayedWarehouses = stockModalOnlyWithStock ? warehousesWithStock : stockBreakdownData.warehouses;

                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          Rincian per Gudang ({displayedWarehouses.length} {stockModalOnlyWithStock ? (locale === 'id' ? 'Gudang Ada Stok' : 'Warehouses with Stock') : (locale === 'id' ? 'Semua Gudang' : 'All Warehouses')})
                        </div>

                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={stockModalOnlyWithStock}
                            onChange={(e) => setStockModalOnlyWithStock(e.target.checked)}
                            style={{ accentColor: 'var(--brand-ocean)', cursor: 'pointer' }}
                          />
                          <span>{locale === 'id' ? `Hanya gudang yang ada stok (${warehousesWithStock.length}/${stockBreakdownData.warehouses.length})` : `Only warehouses with stock (${warehousesWithStock.length}/${stockBreakdownData.warehouses.length})`}</span>
                        </label>
                      </div>

                      <div className="table-responsive" style={{ border: '1px solid var(--border-subtle)', borderRadius: '10px', overflow: 'hidden' }}>
                        <table className="data-table" style={{ fontSize: '13px' }}>
                          <thead>
                            <tr>
                              <th>{locale === 'id' ? 'Gudang & Outlet' : 'Warehouse & Outlet'}</th>
                              <th>{locale === 'id' ? 'Tipe Gudang' : 'Warehouse Type'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Stok Fisik' : 'On-Hand Stock'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Siap Jual' : 'Available'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'HPP Satuan' : 'Unit COGS'}</th>
                              <th style={{ textAlign: 'right' }}>{locale === 'id' ? 'Total Valuasi' : 'Total Valuation'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {displayedWarehouses.length === 0 ? (
                              <tr>
                                <td colSpan={6} style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)' }}>
                                  <div style={{ fontSize: '24px', marginBottom: '6px' }}>📦</div>
                                  <strong style={{ fontSize: '14px', color: 'var(--text-main)', display: 'block' }}>
                                    {locale === 'id' ? "Belum ada saldo stok fisik di gudang manapun" : "No physical stock in any warehouse yet"}
                                  </strong>
                                  <p style={{ fontSize: '12px', margin: '4px 0 12px', color: 'var(--text-muted)' }}>
                                    Semua {stockBreakdownData.warehouses.length} gudang saat ini memiliki saldo 0 {stockBreakdownData.product.uomName}.
                                  </p>
                                  {stockModalOnlyWithStock && stockBreakdownData.warehouses.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => setStockModalOnlyWithStock(false)}
                                      className="btn btn-secondary btn-xs"
                                    >
                                      Tampilkan Seluruh {stockBreakdownData.warehouses.length} Gudang (Saldo 0)
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ) : (
                              displayedWarehouses.map((wh) => (
                                <React.Fragment key={wh.warehouseId}>
                                  <tr style={{ background: wh.qtyOnHand > 0 ? 'var(--color-info-bg)' : undefined }}>
                                    <td>
                                      <strong style={{ color: 'var(--text-main)', display: 'block' }}>{wh.warehouseName}</strong>
                                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                        Kode: {wh.warehouseCode} • Outlet: <strong>{wh.outletName}</strong>
                                      </span>
                                    </td>
                                    <td>
                                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                        {wh.isSalesWarehouse && <span className="badge badge-success" style={{ fontSize: '10px' }}>Sales</span>}
                                        {wh.isDefault && <span className="badge badge-primary" style={{ fontSize: '10px' }}>Default</span>}
                                      </div>
                                    </td>
                                    <td style={{ textAlign: 'right', fontWeight: 700, fontSize: '14px', color: wh.qtyOnHand > 0 ? 'var(--text-main)' : 'var(--text-muted)' }}>
                                      {wh.qtyOnHand.toLocaleString(currencyLocale)} {stockBreakdownData.product.uomName}
                                    </td>
                                    <td style={{ textAlign: 'right', fontWeight: 700, fontSize: '14px', color: wh.qtyAvailable > 0 ? 'var(--color-success)' : 'var(--text-muted)' }}>
                                      {wh.qtyAvailable.toLocaleString(currencyLocale)} {stockBreakdownData.product.uomName}
                                    </td>
                                    <td style={{ textAlign: 'right', color: 'var(--text-main)' }}>
                                      Rp {Math.round(wh.avgCost).toLocaleString(currencyLocale)}
                                    </td>
                                    <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                      Rp {Math.round(wh.totalValuation).toLocaleString(currencyLocale)}
                                    </td>
                                  </tr>

                                  {/* Lot Breakdown */}
                                  {wh.lots && wh.lots.length > 0 && (
                                    <tr>
                                      <td colSpan={6} style={{ padding: '8px 16px', background: 'var(--bg-subtle)' }}>
                                        <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                                          Rincian Lot di {wh.warehouseName}:
                                        </div>
                                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                          {wh.lots.map((lot) => (
                                            <div
                                              key={lot.lotId || lot.lotNumber}
                                              style={{
                                                padding: '4px 10px',
                                                borderRadius: '6px',
                                                background: 'var(--bg-surface)',
                                                border: '1px solid var(--border-subtle)',
                                                fontSize: '11px',
                                              }}
                                            >
                                              <strong>Lot: {lot.lotNumber}</strong>
                                              {lot.expiryDate && (
                                                <span style={{ color: 'var(--text-muted)', marginLeft: '6px' }}>
                                                  (Exp: {new Date(lot.expiryDate).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US')})
                                                </span>
                                              )}
                                              <span style={{ marginLeft: '8px', fontWeight: 700, color: 'var(--color-success)' }}>
                                                {lot.qtyOnHand} {stockBreakdownData.product.uomName}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}
              </>
            ) : null}
          </div>

          {/* Footer */}
          <div
            style={{
              flexShrink: 0,
              padding: '14px 24px',
              borderTop: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div>
              {stockBreakdownData && (
                <Link
                  href={`/inventory/stock-card?productId=${stockBreakdownData.product.id}`}
                  className="btn btn-secondary btn-sm"
                  style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  {locale === 'id' ? "Lihat Riwayat Kartu Stok →" : "View Stock Card History →"}
                </Link>
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  setStockModalProductId(null);
                  setStockBreakdownData(null);
                }}
                className="btn btn-secondary"
              >
                {locale === 'id' ? "Tutup" : "Close"}
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>
      {/* Quick Modal: Create Category */}
      <ModalPortal isOpen={quickCatOpen} onClose={() => setQuickCatOpen(false)}>
        <form
          onSubmit={handleCreateQuickCategory}
          style={{
            width: '100%',
            maxWidth: '440px',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
            overflow: 'hidden',
            margin: 'auto',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>+ {locale === 'id' ? 'Tambah Kategori Cepat' : 'Quick Add Category'}</h3>
            <button type="button" onClick={() => setQuickCatOpen(false)} className="btn btn-ghost btn-sm" style={{ borderRadius: '50%', width: '28px', height: '28px', padding: 0 }}>✕</button>
          </div>
          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Kode Kategori' : 'Category Code'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input
                type="text"
                className="form-input"
                value={quickCatForm.code}
                onChange={(e) => setQuickCatForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                required
                style={{ fontFamily: 'monospace', fontWeight: 700 }}
              />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Nama Kategori' : 'Category Name'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: Minuman Botol' : 'e.g. Bottled Beverages'}
                value={quickCatForm.name}
                onChange={(e) => setQuickCatForm((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>
          </div>
          <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" onClick={() => setQuickCatOpen(false)} className="btn btn-secondary btn-sm">{t('common.cancel')}</button>
            <button type="submit" className="btn btn-primary btn-sm">{locale === 'id' ? 'Simpan & Pilih' : 'Save & Select'}</button>
          </div>
        </form>
      </ModalPortal>

      {/* Quick Modal: Create Brand */}
      <ModalPortal isOpen={quickBrandOpen} onClose={() => setQuickBrandOpen(false)}>
        <form
          onSubmit={handleCreateQuickBrand}
          style={{
            width: '100%',
            maxWidth: '440px',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
            overflow: 'hidden',
            margin: 'auto',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>+ {locale === 'id' ? 'Tambah Brand Cepat' : 'Quick Add Brand'}</h3>
            <button type="button" onClick={() => setQuickBrandOpen(false)} className="btn btn-ghost btn-sm" style={{ borderRadius: '50%', width: '28px', height: '28px', padding: 0 }}>✕</button>
          </div>
          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Kode Brand' : 'Brand Code'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input
                type="text"
                className="form-input"
                value={quickBrandForm.code}
                onChange={(e) => setQuickBrandForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                required
                style={{ fontFamily: 'monospace', fontWeight: 700 }}
              />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Nama Brand / Merek' : 'Brand Name'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: Coca Cola' : 'e.g. Coca Cola'}
                value={quickBrandForm.name}
                onChange={(e) => setQuickBrandForm((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>
          </div>
          <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" onClick={() => setQuickBrandOpen(false)} className="btn btn-secondary btn-sm">{t('common.cancel')}</button>
            <button type="submit" className="btn btn-primary btn-sm">{locale === 'id' ? 'Simpan & Pilih' : 'Save & Select'}</button>
          </div>
        </form>
      </ModalPortal>

      {/* Quick Modal: Create UOM */}
      <ModalPortal isOpen={quickUomOpen} onClose={() => setQuickUomOpen(false)}>
        <form
          onSubmit={handleCreateQuickUom}
          style={{
            width: '100%',
            maxWidth: '440px',
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '16px',
            border: '1px solid var(--border-strong)',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
            overflow: 'hidden',
            margin: 'auto',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>+ {locale === 'id' ? 'Tambah Satuan (UoM) Cepat' : 'Quick Add Unit (UoM)'}</h3>
            <button type="button" onClick={() => setQuickUomOpen(false)} className="btn btn-ghost btn-sm" style={{ borderRadius: '50%', width: '28px', height: '28px', padding: 0 }}>✕</button>
          </div>
          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Kode Satuan (Huruf Besar)' : 'Unit Code (Uppercase)'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: DUS, PACK, LUSIN' : 'e.g. BOX, PACK, DOZEN'}
                value={quickUomForm.code}
                onChange={(e) => setQuickUomForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                required
                style={{ fontFamily: 'monospace', fontWeight: 700 }}
              />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Nama Satuan' : 'Unit Name'} <span style={{ color: 'var(--color-danger)' }}>*</span></label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: Dus/Karton' : 'e.g. Carton Box'}
                value={quickUomForm.name}
                onChange={(e) => setQuickUomForm((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">{locale === 'id' ? 'Simbol Tampilan' : 'Display Symbol'}</label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? 'Contoh: dus' : 'e.g. box'}
                value={quickUomForm.symbol}
                onChange={(e) => setQuickUomForm((prev) => ({ ...prev, symbol: e.target.value }))}
              />
            </div>
          </div>
          <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" onClick={() => setQuickUomOpen(false)} className="btn btn-secondary btn-sm">{t('common.cancel')}</button>
            <button type="submit" className="btn btn-primary btn-sm">{locale === 'id' ? 'Simpan & Pilih' : 'Save & Select'}</button>
          </div>
        </form>
      </ModalPortal>

      {/* Modal: Barcode & Shelf Price Tag Printing */}
      <ModalPortal
        isOpen={isBarcodeLabelModalOpen && Boolean(selectedProductForLabel)}
        onClose={() => setIsBarcodeLabelModalOpen(false)}
      >
        {selectedProductForLabel && (
          <div
            className="modal-card modal-card-lg"
            style={{
              width: '100%',
              maxWidth: '720px',
              backgroundColor: 'var(--bg-surface)',
              borderRadius: '16px',
              border: '1px solid var(--border-strong)',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
              overflow: 'hidden',
              margin: 'auto',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              className="no-print"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                background: 'var(--bg-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                    {locale === 'id' ? 'Cetak Label Barcode & Rak' : 'Print Barcode & Shelf Labels'}
                  </h3>
                  <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-muted)' }}>
                    {selectedProductForLabel.name} ({selectedProductForLabel.sku})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBarcodeLabelModalOpen(false)}
                className="btn btn-ghost btn-sm"
                style={{ borderRadius: '50%', width: '28px', height: '28px', padding: 0 }}
              >
                ✕
              </button>
            </div>

            {/* Modal Controls (No Print) */}
            <div
              className="no-print"
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                background: 'var(--bg-card)',
                display: 'grid',
                gridTemplateColumns: '1.2fr 1fr 1fr',
                gap: '12px',
                alignItems: 'end',
              }}
            >
              <div>
                <label className="form-label" style={{ fontSize: '11px', fontWeight: 700, marginBottom: '4px' }}>
                  {locale === 'id' ? 'Format Label:' : 'Label Format:'}
                </label>
                <select
                  className="form-input form-select"
                  value={labelType}
                  onChange={(e) => setLabelType(e.target.value as any)}
                  style={{ fontSize: '12px', padding: '6px 10px' }}
                >
                  <option value="barcode_thermal">{locale === 'id' ? "Stiker Barcode Produk (40x30mm)" : "Product Barcode Sticker (40x30mm)"}</option>
                  <option value="shelf_price_tag">{locale === 'id' ? "Label Rak Toko (70x35mm)" : "Store Shelf Label (70x35mm)"}</option>
                </select>
              </div>

              <div>
                <label className="form-label" style={{ fontSize: '11px', fontWeight: 700, marginBottom: '4px' }}>
                  {locale === 'id' ? 'Jumlah Salinan (Pcs):' : 'Copies:'}
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  className="form-input"
                  value={labelCopies}
                  onChange={(e) => setLabelCopies(Math.max(1, Math.min(100, parseInt(e.target.value) || 1)))}
                  style={{ fontSize: '12px', padding: '6px 10px' }}
                />
              </div>

              {selectedProductForLabel.hasVariants && selectedProductForLabel.variants && selectedProductForLabel.variants.length > 0 && (
                <div>
                  <label className="form-label" style={{ fontSize: '11px', fontWeight: 700, marginBottom: '4px' }}>
                    {locale === 'id' ? 'Varian:' : 'Variant:'}
                  </label>
                  <select
                    className="form-input form-select"
                    value={selectedVariantIdForLabel}
                    onChange={(e) => setSelectedVariantIdForLabel(e.target.value)}
                    style={{ fontSize: '12px', padding: '6px 10px' }}
                  >
                    <option value="all">{locale === 'id' ? 'Produk Utama / Semua' : 'Main Product / All'}</option>
                    {selectedProductForLabel.variants.map((v: any) => (
                      <option key={v.id} value={v.id}>
                        {v.variantName} ({v.sku})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontWeight: 700 }}
                >
                  {locale === 'id' ? 'Cetak' : 'Print'}
                </button>
              </div>
            </div>

            {/* Live Preview & Printable Container */}
            <div
              style={{
                padding: '20px',
                overflowY: 'auto',
                flex: 1,
                background: 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <div
                className="printable-thermal"
                style={{
                  background: '#ffffff', /* printable thermal paper */
                  color: '#000000',
                  padding: '12px',
                  borderRadius: '8px',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                {Array.from({ length: labelCopies }).map((_, copyIdx) => {
                  const activeVariant = selectedVariantIdForLabel !== 'all' && selectedProductForLabel.variants
                    ? selectedProductForLabel.variants.find((v: any) => v.id === selectedVariantIdForLabel)
                    : null;
                  const barcodeValue = activeVariant?.barcode || activeVariant?.sku || selectedProductForLabel.barcode || selectedProductForLabel.sku || '000000';
                  const displayName = activeVariant ? `${selectedProductForLabel.name} - ${activeVariant.variantName}` : selectedProductForLabel.name;
                  const displayPrice = activeVariant?.sellingPrice ?? selectedProductForLabel.baseSellingPrice;
                  const svgHtml = generateBarcode128Svg(barcodeValue, labelType === 'barcode_thermal' ? 28 : 24);

                  if (labelType === 'barcode_thermal') {
                    return (
                      <div
                        key={copyIdx}
                        style={{
                          width: '180px',
                          border: '1px dashed #94a3b8',
                          padding: '6px 8px',
                          background: '#ffffff', /* printable sticker */
                          color: '#000000',
                          textAlign: 'center',
                          fontFamily: 'system-ui, -apple-system, sans-serif',
                          pageBreakInside: 'avoid',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                        }}
                      >
                        <div style={{ fontSize: '8px', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)', fontWeight: 700 }}>
                          {selectedProductForLabel.brand?.name || 'RjPOS RETAIL'}
                        </div>
                        <div
                          style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            lineHeight: 1.2,
                            maxHeight: '24px',
                            overflow: 'hidden',
                            marginTop: '2px',
                            marginBottom: '4px',
                          }}
                        >
                          {displayName}
                        </div>

                        {/* Barcode SVG */}
                        <div
                          style={{ width: '100%', maxWidth: '160px', margin: '0 auto' }}
                          dangerouslySetInnerHTML={{ __html: svgHtml }}
                        />

                        <div style={{ fontSize: '8.5px', fontFamily: 'monospace', letterSpacing: '1px', marginTop: '1px', color: 'var(--text-main)' }}>
                          {barcodeValue}
                        </div>

                        <div style={{ fontSize: '13px', fontWeight: 700, marginTop: '3px', color: '#000000' }}>
                          Rp {Number(displayPrice || 0).toLocaleString('id-ID')}
                        </div>
                      </div>
                    );
                  }

                  // Shelf Price Tag (70x35mm)
                  return (
                    <div
                      key={copyIdx}
                      style={{
                        width: '280px',
                        border: '2px solid #000000',
                        borderRadius: '4px',
                        padding: '8px 10px',
                        background: '#ffffff', /* printable shelf tag */
                        color: '#000000',
                        fontFamily: 'system-ui, -apple-system, sans-serif',
                        pageBreakInside: 'avoid',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid #cbd5e1', paddingBottom: '4px', marginBottom: '6px' }}>
                        <div>
                          <div style={{ fontSize: '8px', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                            {selectedProductForLabel.category?.name || 'UMUM'}
                          </div>
                          <div style={{ fontSize: '12px', fontWeight: 700, lineHeight: 1.2 }}>
                            {displayName}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <span style={{ fontSize: '8px', border: '1px solid #000', padding: '1px 4px', fontWeight: 700 }}>
                            {selectedProductForLabel.baseUom?.code || selectedProductForLabel.baseUom?.name || 'Unit'}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div
                            style={{ width: '130px', margin: '0 0 2px 0' }}
                            dangerouslySetInnerHTML={{ __html: svgHtml }}
                          />
                          <div style={{ fontSize: '8.5px', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                            {barcodeValue}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '7.5px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{locale === 'id' ? "Harga Satuan" : "Unit Price"}</div>
                          <div style={{ fontSize: '16px', fontWeight: 700, letterSpacing: '-0.5px' }}>
                            Rp {Number(displayPrice || 0).toLocaleString('id-ID')}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div
              className="no-print"
              style={{
                padding: '12px 20px',
                borderTop: '1px solid var(--border-subtle)',
                background: 'var(--bg-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Format thermal bersih otomatis tanpa latar belakang gelap." : "Clean thermal format automatically, without dark background."}
              </div>
              <button
                type="button"
                onClick={() => setIsBarcodeLabelModalOpen(false)}
                className="btn btn-secondary btn-sm"
              >
                {t('common.close') || 'Tutup'}
              </button>
            </div>
          </div>
        )}
      </ModalPortal>
    </div>
  );
}
