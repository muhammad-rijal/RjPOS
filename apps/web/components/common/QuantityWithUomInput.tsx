'use client';

import React, { useMemo } from 'react';
import { useI18n } from '@/lib/i18n';

export interface UomOptionItem {
  id: string;
  code: string;
  name: string;
  conversionRatio: number;
  isBase: boolean;
}

interface QuantityWithUomInputProps {
  productId?: string;
  product?: {
    id?: string;
    baseUomId?: string;
    baseUom?: { id: string; code: string; name: string };
    uomConversions?: Array<{
      id?: string;
      fromUomId: string;
      toUomId?: string;
      conversionRatio: number;
      fromUom?: { id: string; code: string; name: string };
      toUom?: { id: string; code: string; name: string };
    }>;
  } | null;
  products?: any[];
  qty: number | '' | string;
  selectedUomId?: string;
  onChangeQty: (qty: any) => void;
  onChangeUom?: (uomId: string, ratio: number) => void;
  min?: number;
  step?: number | string;
  disabled?: boolean;
  style?: React.CSSProperties;
  inputStyle?: React.CSSProperties;
  selectStyle?: React.CSSProperties;
  placeholder?: string;
  onBlur?: () => void;
  size?: 'sm' | 'md';
}

export function QuantityWithUomInput({
  productId,
  product,
  products,
  qty,
  selectedUomId,
  onChangeQty,
  onChangeUom,
  min = 0,
  step = 'any',
  disabled = false,
  style,
  inputStyle,
  selectStyle,
  placeholder = '0',
  onBlur,
  size = 'md',
}: QuantityWithUomInputProps) {
  const { locale } = useI18n();
  // Resolve product object
  const currentProduct = useMemo(() => {
    if (product) return product;
    if (productId && products && products.length > 0) {
      return products.find((p) => p.id === productId) || null;
    }
    return null;
  }, [product, productId, products]);

  // Build available UOM list for this specific product
  const availableUoms: UomOptionItem[] = useMemo(() => {
    if (!currentProduct) return [];

    const list: UomOptionItem[] = [];

    // 1. Base UOM (Default)
    const baseId = currentProduct.baseUom?.id || currentProduct.baseUomId || '';
    const baseCode = currentProduct.baseUom?.code || currentProduct.baseUom?.name || 'Unit';
    const baseName = currentProduct.baseUom?.name || baseCode;

    if (baseId) {
      list.push({
        id: baseId,
        code: baseCode,
        name: baseName,
        conversionRatio: 1,
        isBase: true,
      });
    }

    // 2. Product UOM Conversions
    const conversions = currentProduct.uomConversions || [];
    for (const c of conversions) {
      const fromId = c.fromUom?.id || c.fromUomId;
      const fromCode = c.fromUom?.code || c.fromUom?.name || 'Unit';
      const fromName = c.fromUom?.name || fromCode;
      const ratio = Number(c.conversionRatio) || 1;

      if (fromId && fromId !== baseId && !list.some((u) => u.id === fromId)) {
        list.push({
          id: fromId,
          code: fromCode,
          name: fromName,
          conversionRatio: ratio,
          isBase: false,
        });
      }
    }

    return list;
  }, [currentProduct]);

  // Active chosen UOM
  const activeUom = useMemo(() => {
    if (!selectedUomId && availableUoms.length > 0) return availableUoms[0];
    return availableUoms.find((u) => u.id === selectedUomId) || availableUoms[0] || null;
  }, [selectedUomId, availableUoms]);

  const handleSelectUom = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const chosenId = e.target.value;
    const found = availableUoms.find((u) => u.id === chosenId);
    if (found && onChangeUom) {
      onChangeUom(found.id, found.conversionRatio);
    }
  };

  const isSmall = size === 'sm';
  const numQty = typeof qty === 'number' ? qty : parseFloat(String(qty)) || 0;
  const isNonBase = Boolean(activeUom && !activeUom.isBase && (activeUom.conversionRatio || 1) !== 1 && numQty > 0);
  const baseQty = numQty * (activeUom?.conversionRatio || 1);
  const baseUomCode = availableUoms.find((u) => u.isBase)?.code || currentProduct.baseUom?.code || currentProduct.baseUom?.name || 'Unit';

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: '2px', ...style }}>
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'stretch',
          borderRadius: 'var(--radius-sm, 6px)',
          border: '1px solid var(--border-color, rgba(255,255,255,0.15))',
          backgroundColor: 'var(--bg-surface, #1e293b)',
          overflow: 'hidden',
          boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
        }}
      >
        {/* QTY INPUT */}
        <input
          type="number"
          min={min}
          step={step}
          disabled={disabled}
          placeholder={placeholder || '0'}
          value={qty ?? ''}
          onChange={(e) => onChangeQty(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={onBlur}
          style={{
            width: '70px',
            minWidth: '55px',
            height: isSmall ? '30px' : '36px',
            padding: isSmall ? '2px 6px' : '4px 8px',
            textAlign: 'center',
            fontWeight: 700,
            fontSize: isSmall ? '13px' : '14px',
            color: 'var(--text-main, #f8fafc)',
            backgroundColor: 'transparent',
            border: 'none',
            outline: 'none',
            fontFamily: 'var(--font-mono, monospace)',
            ...inputStyle,
          }}
        />

        {/* UOM SELECTOR / BADGE */}
        {availableUoms.length > 1 ? (
          <select
            value={activeUom?.id || ''}
            onChange={handleSelectUom}
            disabled={disabled || availableUoms.length <= 1}
            style={{
              height: isSmall ? '30px' : '36px',
              padding: isSmall ? '2px 6px' : '2px 8px',
              fontSize: isSmall ? '11px' : '12px',
              fontWeight: 700,
              color: 'var(--brand-ocean, #38bdf8)',
              backgroundColor: 'rgba(56, 189, 248, 0.08)',
              border: 'none',
              borderLeft: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
              cursor: disabled ? 'not-allowed' : 'pointer',
              outline: 'none',
              ...selectStyle,
            }}
            title={locale === 'id' ? 'Pilih satuan untuk konversi otomatis ke Satuan Utama' : 'Select unit of measure for auto conversion to Base Unit'}
          >
            {availableUoms.map((u) => (
              <option key={u.id} value={u.id} style={{ backgroundColor: 'var(--bg-surface, #1e293b)', color: 'var(--text-main, #f8fafc)' }}>
                {u.code} {u.isBase ? '' : `(x${u.conversionRatio})`}
              </option>
            ))}
          </select>
        ) : (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: isSmall ? '30px' : '36px',
              padding: isSmall ? '2px 8px' : '4px 10px',
              fontSize: isSmall ? '11px' : '12px',
              fontWeight: 700,
              color: activeUom?.code ? 'var(--brand-ocean, #38bdf8)' : 'var(--text-muted, #94a3b8)',
              backgroundColor: 'rgba(56, 189, 248, 0.06)',
              borderLeft: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
              whiteSpace: 'nowrap',
              userSelect: 'none',
              ...selectStyle,
            }}
          >
            {activeUom?.code || (currentProduct ? (currentProduct.baseUom?.code || currentProduct.baseUom?.name || 'Unit') : '-')}
          </span>
        )}
      </div>

      {isNonBase && (
        <span
          style={{
            fontSize: '11px',
            color: 'var(--brand-ocean, #38bdf8)',
            fontWeight: 700,
            paddingLeft: '2px',
            whiteSpace: 'nowrap',
          }}
          title={locale === 'id' ? 'Kuantitas otomatis dihitung dalam Satuan Utama' : 'Quantity automatically calculated in Base Unit'}
        >
          = {Number(baseQty.toFixed(4)).toLocaleString()} {baseUomCode}
        </span>
      )}
    </div>
  );
}
