'use client';

import React, { ReactNode } from 'react';
import { Pagination } from './Pagination';
import { useI18n } from '@/lib/i18n';

export interface ColumnDef<T> {
  key: string;
  header: ReactNode;
  render?: (item: T, index: number) => ReactNode;
  align?: 'left' | 'center' | 'right';
  width?: string | number;
  className?: string;
}

interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  data: T[];
  keyExtractor: (item: T, index: number) => string | number;
  loading?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyIcon?: string;
  emptyAction?: ReactNode;
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange?: (pageSize: number) => void;
  };
  onRowClick?: (item: T) => void;
  className?: string;
}

export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  loading = false,
  emptyTitle,
  emptyMessage,
  emptyIcon = '📋',
  emptyAction,
  pagination,
  onRowClick,
  className = '',
}: DataTableProps<T>) {
  const { locale } = useI18n();
  const resolvedEmptyTitle = emptyTitle || (locale === 'id' ? 'Tidak ada data ditemukan' : 'No data records found');
  const resolvedEmptyMessage = emptyMessage || (locale === 'id' ? 'Belum ada data yang tersedia untuk filter atau pencarian ini.' : 'No data available matching your current search or filter.');

  return (
    <div className={`data-table-wrapper ${className}`} style={{ width: '100%' }}>
      <div
        className="table-responsive"
        style={{
          width: '100%',
          overflowX: 'auto',
          borderRadius: 'var(--radius-md, 10px)',
          border: '1px solid var(--border-subtle, #DCE8EE)',
          background: 'var(--bg-surface, #FFFFFF)',
        }}
      >
        <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--bg-subtle, #EBF3F7)', borderBottom: '1px solid var(--border-subtle, #DCE8EE)' }}>
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={{
                    padding: '12px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--text-muted, #4B6E83)',
                    textAlign: col.align || 'left',
                    width: col.width,
                    whiteSpace: 'nowrap',
                  }}
                  className={col.className}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              // Shimmer Loading Skeletons
              Array.from({ length: 5 }).map((_, rIdx) => (
                <tr key={`skeleton_${rIdx}`} style={{ borderBottom: '1px solid var(--border-subtle, #DCE8EE)' }}>
                  {columns.map((col, cIdx) => (
                    <td key={`skel_cell_${cIdx}`} style={{ padding: '14px' }}>
                      <div
                        className="skeleton-shimmer"
                        style={{
                          height: '16px',
                          width: cIdx === 0 ? '60%' : cIdx === columns.length - 1 ? '40%' : '80%',
                          margin: col.align === 'right' ? '0 0 0 auto' : col.align === 'center' ? '0 auto' : '0',
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))
            ) : data.length === 0 ? (
              // Empty State
              <tr>
                <td colSpan={columns.length} style={{ padding: '48px 20px', textAlign: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', maxWidth: '380px', margin: '0 auto' }}>
                    <span style={{ fontSize: '36px', lineHeight: 1 }}>{emptyIcon}</span>
                    <h4 style={{ margin: '4px 0 0 0', fontSize: '15px', fontWeight: 700, color: 'var(--text-main, #102B3F)' }}>
                      {resolvedEmptyTitle}
                    </h4>
                    <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--text-muted, #4B6E83)', lineHeight: 1.45 }}>
                      {resolvedEmptyMessage}
                    </p>
                    {emptyAction && <div style={{ marginTop: '12px' }}>{emptyAction}</div>}
                  </div>
                </td>
              </tr>
            ) : (
              // Data Rows
              data.map((item, index) => (
                <tr
                  key={keyExtractor(item, index)}
                  onClick={() => onRowClick && onRowClick(item)}
                  style={{
                    borderBottom: '1px solid var(--border-subtle, #DCE8EE)',
                    cursor: onRowClick ? 'pointer' : 'default',
                    transition: 'background-color 0.12s ease',
                  }}
                  className="data-table-row"
                >
                  {columns.map((col) => {
                    const value = (item as any)[col.key];
                    return (
                      <td
                        key={col.key}
                        style={{
                          padding: '12px 14px',
                          fontSize: '13px',
                          color: 'var(--text-main, #102B3F)',
                          textAlign: col.align || 'left',
                          verticalAlign: 'middle',
                        }}
                        className={col.className}
                      >
                        {col.render ? col.render(item, index) : value !== undefined && value !== null ? String(value) : '-'}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {pagination && !loading && data.length > 0 && (
        <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
          <Pagination
            currentPage={pagination.page}
            totalItems={pagination.total}
            pageSize={pagination.pageSize}
            onPageChange={pagination.onPageChange}
          />
        </div>
      )}
    </div>
  );
}
