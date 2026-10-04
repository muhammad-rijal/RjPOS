'use client';

import React, { useState, useRef, useEffect, ReactNode } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/lib/i18n';

export interface ActionMenuItem {
  id?: string;
  label: string;
  icon?: ReactNode;
  onClick?: () => void | Promise<void>;
  href?: string;
  variant?: 'default' | 'primary' | 'danger' | 'warning' | 'success';
  danger?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  permission?: string;
  confirmMessage?: string; // If provided, shows confirmation before firing onClick
}

interface ActionMenuProps {
  items?: ActionMenuItem[];
  actions?: ActionMenuItem[];
  size?: 'sm' | 'md' | 'lg';
  align?: 'left' | 'right';
  forceDropdown?: boolean;
  className?: string;
  triggerLabel?: string;
}

export function ActionMenu({
  items,
  actions,
  size = 'sm',
  align = 'right',
  forceDropdown = false,
  className = '',
  triggerLabel,
}: ActionMenuProps) {
  const { hasPermission } = useAuth();
  const { locale, t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [confirmItem, setConfirmItem] = useState<ActionMenuItem | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const effectiveItems = items || actions || [];

  const menuRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Filter visible items based on hidden & RBAC permission
  const visibleItems = effectiveItems.filter((item) => {
    if (item.hidden) return false;
    if (item.permission && !hasPermission(item.permission)) return false;
    return true;
  });

  // Handle click outside and Escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    // Smart viewport collision detection (Flip up if near bottom)
    if (menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();
      const windowHeight = window.innerHeight;
      const spaceBelow = windowHeight - rect.bottom;
      const estimatedMenuHeight = visibleItems.length * 40 + 16;
      if (spaceBelow < estimatedMenuHeight && rect.top > estimatedMenuHeight) {
        setDropUp(true);
      } else {
        setDropUp(false);
      }
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, visibleItems.length]);

  if (visibleItems.length === 0) return null;

  // Single Action Direct Button (if not forced to dropdown)
  if (visibleItems.length === 1 && !forceDropdown) {
    const single = visibleItems[0];
    if (!single) return null;
    const isDanger = single.variant === 'danger' || single.danger;

    if (single.href) {
      return (
        <Link
          href={single.href}
          className={`btn btn-${isDanger ? 'danger' : 'outline'} btn-${size} ${className}`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontWeight: 600,
            whiteSpace: 'nowrap',
          }}
        >
          {single.icon && <span>{single.icon}</span>}
          <span>{single.label}</span>
        </Link>
      );
    }

    return (
      <button
        type="button"
        disabled={single.disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (single.confirmMessage) {
            setConfirmItem(single);
          } else if (single.onClick) {
            single.onClick();
          }
        }}
        className={`btn btn-${isDanger ? 'danger' : 'outline'} btn-${size} ${className}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          fontWeight: 600,
          whiteSpace: 'nowrap',
        }}
      >
        {single.icon && <span>{single.icon}</span>}
        <span>{single.label}</span>
      </button>
    );
  }

  const handleActionClick = (item: ActionMenuItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setIsOpen(false);
    if (item.confirmMessage) {
      setConfirmItem(item);
    } else if (item.onClick) {
      item.onClick();
    }
  };

  const handleConfirmExecute = async () => {
    if (!confirmItem) return;
    setIsConfirming(true);
    try {
      if (confirmItem.onClick) {
        await confirmItem.onClick();
      }
    } finally {
      setIsConfirming(false);
      setConfirmItem(null);
    }
  };

  return (
    <>
      <div
        ref={menuRef}
        className={`action-menu-container ${className}`}
        style={{ position: 'relative', display: 'inline-block' }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          aria-label={triggerLabel || 'Menu aksi'}
          className={`btn btn-outline btn-${size}`}
          style={{
            padding: size === 'sm' ? '4px 8px' : '6px 10px',
            minWidth: '32px',
            height: size === 'sm' ? '28px' : '34px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            background: isOpen ? 'var(--bg-subtle)' : 'var(--bg-surface)',
            borderColor: isOpen ? 'var(--brand-ocean)' : 'var(--border-subtle)',
            color: 'var(--text-main)',
            borderRadius: 'var(--radius-sm)',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          {triggerLabel ? (
            <>
              <span>{triggerLabel}</span>
              <span style={{ fontSize: '10px', opacity: 0.7 }}>▾</span>
            </>
          ) : (
            <span style={{ fontSize: '16px', fontWeight: 700, lineHeight: 1, letterSpacing: '1px' }}>⋮</span>
          )}
        </button>

        {isOpen && (
          <div
            ref={dropdownRef}
            className="action-menu-dropdown"
            role="menu"
            style={{
              position: 'absolute',
              [dropUp ? 'bottom' : 'top']: 'calc(100% + 4px)',
              [align === 'left' ? 'left' : 'right']: 0,
              minWidth: '170px',
              maxWidth: '260px',
              background: 'var(--bg-surface, #FFFFFF)',
              borderRadius: 'var(--radius-md, 10px)',
              border: '1px solid var(--border-subtle, #DCE8EE)',
              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.08)',
              padding: '6px',
              zIndex: 1000,
              display: 'flex',
              flexDirection: 'column',
              gap: '2px',
            }}
          >
            {visibleItems.map((item, idx) => {
              const isDanger = item.variant === 'danger' || item.danger;
              if (item.href) {
                return (
                  <Link
                    key={item.id || idx}
                    href={item.href}
                    role="menuitem"
                    onClick={() => setIsOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      width: '100%',
                      padding: '8px 10px',
                      fontSize: '12.5px',
                      fontWeight: isDanger ? 600 : 500,
                      textAlign: 'left',
                      background: 'transparent',
                      borderRadius: 'var(--radius-sm, 6px)',
                      color: isDanger
                        ? 'var(--color-danger, #EF4444)'
                        : 'var(--text-main, #102B3F)',
                      textDecoration: 'none',
                      transition: 'background 0.12s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = isDanger
                        ? 'var(--color-danger-bg, #FEF2F2)'
                        : 'var(--bg-subtle, #EBF3F7)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    {item.icon && <span style={{ fontSize: '14px', flexShrink: 0 }}>{item.icon}</span>}
                    <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {item.label}
                    </span>
                  </Link>
                );
              }

              return (
                <button
                  key={item.id || idx}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={(e) => handleActionClick(item, e)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    width: '100%',
                    padding: '8px 10px',
                    fontSize: '12.5px',
                    fontWeight: isDanger ? 600 : 500,
                    textAlign: 'left',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 'var(--radius-sm, 6px)',
                    color: isDanger
                      ? 'var(--color-danger, #EF4444)'
                      : item.disabled
                      ? 'var(--text-subtle)'
                      : 'var(--text-main, #102B3F)',
                    cursor: item.disabled ? 'not-allowed' : 'pointer',
                    opacity: item.disabled ? 0.5 : 1,
                    transition: 'background 0.12s ease',
                  }}
                  onMouseEnter={(e) => {
                    if (!item.disabled) {
                      e.currentTarget.style.background = isDanger
                        ? 'var(--color-danger-bg, #FEF2F2)'
                        : 'var(--bg-subtle, #EBF3F7)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  {item.icon && <span style={{ fontSize: '14px', flexShrink: 0 }}>{item.icon}</span>}
                  <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Modal for Destructive or Protected Actions */}
      {confirmItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 99990,
            padding: '16px',
          }}
          onClick={() => !isConfirming && setConfirmItem(null)}
        >
          <div
            style={{
              background: 'var(--bg-surface, #FFFFFF)',
              color: 'var(--text-main, #102B3F)',
              borderRadius: 'var(--radius-lg, 14px)',
              padding: '24px',
              maxWidth: '440px',
              width: '100%',
              boxShadow: '0 20px 35px -10px rgba(0,0,0,0.3)',
              border: '1px solid var(--border-subtle)',
              animation: 'actionMenuFadeIn 0.2s ease forwards',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '50%',
                  background:
                    confirmItem.variant === 'danger'
                      ? 'var(--color-danger-bg, #FEF2F2)'
                      : 'var(--color-warning-bg, #FFFBEB)',
                  color:
                    confirmItem.variant === 'danger'
                      ? 'var(--color-danger, #EF4444)'
                      : 'var(--color-warning, #F59E0B)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                {confirmItem.variant === 'danger' ? '⚠️' : '❓'}
              </div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                {confirmItem.variant === 'danger'
                  ? (locale === 'id' ? 'Konfirmasi Tindakan Hapus' : 'Confirm Delete Action')
                  : (locale === 'id' ? 'Konfirmasi Tindakan' : 'Confirm Action')}
              </h3>
            </div>

            <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 20px 0' }}>
              {confirmItem.confirmMessage || (locale === 'id' ? 'Apakah Anda yakin ingin melanjutkan tindakan ini?' : 'Are you sure you want to proceed with this action?')}
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                disabled={isConfirming}
                onClick={() => setConfirmItem(null)}
                className="btn btn-outline"
                style={{ padding: '8px 16px', fontSize: '13px' }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={isConfirming}
                onClick={handleConfirmExecute}
                className={`btn btn-${confirmItem.variant === 'danger' ? 'danger' : 'primary'}`}
                style={{ padding: '8px 18px', fontSize: '13px', fontWeight: 700 }}
              >
                {isConfirming ? t('common.processing') : confirmItem.label || (locale === 'id' ? 'Ya, Lanjutkan' : 'Yes, Proceed')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
