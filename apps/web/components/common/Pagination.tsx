'use client';

import React from 'react';
import { useI18n } from '@/lib/i18n';

export interface PaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  className?: string;
  itemLabel?: string;
}

export function Pagination({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100],
  className = '',
  itemLabel,
}: PaginationProps) {
  const { locale } = useI18n();
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const startItem = totalItems === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const endItem = Math.min(safeCurrentPage * pageSize, totalItems);
  const defaultLabel = locale === 'id' ? 'data' : 'items';
  const label = itemLabel || defaultLabel;

  return (
    <div
      className={`pagination-container ${className}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        padding: '12px 18px',
        backgroundColor: 'var(--bg-surface)',
        borderTop: '1px solid var(--border-subtle)',
        fontSize: '13px',
        color: 'var(--text-muted)',
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Left side: Item count info & page size dropdown */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <span style={{ color: 'var(--text-muted)' }}>
          {locale === 'id' ? (
            <>
              Menampilkan <strong style={{ color: 'var(--text-main)' }}>{startItem} - {endItem}</strong> dari total{' '}
              <strong style={{ color: 'var(--brand-ocean)' }}>{totalItems}</strong> {label}
            </>
          ) : (
            <>
              Showing <strong style={{ color: 'var(--text-main)' }}>{startItem} - {endItem}</strong> of{' '}
              <strong style={{ color: 'var(--brand-ocean)' }}>{totalItems}</strong> {label}
            </>
          )}
        </span>

        {onPageSizeChange && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              paddingLeft: '12px',
              borderLeft: '1px solid var(--border-subtle)',
            }}
          >
            <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
              {locale === 'id' ? 'Tampilkan:' : 'Show:'}
            </span>
            <select
              value={pageSize}
              onChange={(e) => {
                const newSize = Number(e.target.value);
                onPageSizeChange(newSize);
                onPageChange(1);
              }}
              style={{
                padding: '3px 8px',
                height: '28px',
                fontSize: '12px',
                fontWeight: 600,
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-strong)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-main)',
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} {locale === 'id' ? 'baris' : 'rows'}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Right side: Clean, simple navigation (Prev - Page X / Y - Next) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
        }}
      >
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={safeCurrentPage <= 1}
          onClick={() => onPageChange(Math.max(1, safeCurrentPage - 1))}
          style={{
            padding: '4px 10px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: safeCurrentPage <= 1 ? 'not-allowed' : 'pointer',
            opacity: safeCurrentPage <= 1 ? 0.4 : 1,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          &larr; {locale === 'id' ? 'Sebelumnya' : 'Previous'}
        </button>

        <span
          style={{
            fontSize: '12px',
            fontWeight: 600,
            color: 'var(--text-main)',
            padding: '0 4px',
            whiteSpace: 'nowrap',
          }}
        >
          {locale === 'id' ? `Halaman ${safeCurrentPage} dari ${totalPages}` : `Page ${safeCurrentPage} of ${totalPages}`}
        </span>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={safeCurrentPage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safeCurrentPage + 1))}
          style={{
            padding: '4px 10px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: safeCurrentPage >= totalPages ? 'not-allowed' : 'pointer',
            opacity: safeCurrentPage >= totalPages ? 0.4 : 1,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          {locale === 'id' ? 'Berikutnya' : 'Next'} &rarr;
        </button>
      </div>
    </div>
  );
}

