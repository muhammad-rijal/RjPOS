'use client';

import React, { useState, useRef, useEffect, useCallback, ReactNode } from 'react';
import { createPortal } from 'react-dom';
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
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [confirmItem, setConfirmItem] = useState<ActionMenuItem | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const effectiveItems = items || actions || [];

  const menuRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Filter visible items based on hidden & RBAC permission
  const visibleItems = effectiveItems.filter((item) => {
    if (item.hidden) return false;
    if (item.permission && !hasPermission(item.permission)) return false;
    return true;
  });

  // Calculate and update dropdown position accurately relative to viewport
  const updatePosition = useCallback(() => {
    if (!menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const windowHeight = window.innerHeight;
    const windowWidth = window.innerWidth;

    // Estimated or measured dimensions
    const menuHeight = dropdownRef.current ? dropdownRef.current.offsetHeight : (visibleItems.length * 38 + 16);
    const menuWidth = dropdownRef.current ? dropdownRef.current.offsetWidth : 190;

    const spaceBelow = windowHeight - rect.bottom;
    const spaceAbove = rect.top;

    // Prefer opening downwards; flip up only if bottom space is insufficient and top space is larger
    const shouldDropUp = spaceBelow < menuHeight && spaceAbove > spaceBelow;

    let top = shouldDropUp ? rect.top - menuHeight - 4 : rect.bottom + 4;
    if (top < 8) top = 8;
    if (top + menuHeight > windowHeight - 8) {
      top = Math.max(8, windowHeight - menuHeight - 8);
    }

    let left = align === 'left' ? rect.left : rect.right - menuWidth;
    if (left + menuWidth > windowWidth - 8) {
      left = windowWidth - menuWidth - 8;
    }
    if (left < 8) {
      left = 8;
    }

    setCoords({ top, left });
  }, [align, visibleItems.length]);

  // Handle click outside, Escape key, and reposition on scroll/resize
  useEffect(() => {
    if (!isOpen) return;

    updatePosition();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handleScrollOrResize = () => {
      updatePosition();
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen, updatePosition]);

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
          {single.icon && typeof single.icon !== 'string' && <span>{single.icon}</span>}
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
        {single.icon && typeof single.icon !== 'string' && <span>{single.icon}</span>}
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

  const toggleDropdown = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isOpen) {
      updatePosition();
    }
    setIsOpen((prev) => !prev);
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
          onClick={toggleDropdown}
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
      </div>

      {/* Render Dropdown via React Portal directly into body to prevent any table clipping */}
      {isOpen &&
        mounted &&
        createPortal(
          <div
            ref={dropdownRef}
            className="action-menu-dropdown"
            role="menu"
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              minWidth: '175px',
              maxWidth: '260px',
              background: 'var(--bg-surface, #FFFFFF)',
              borderRadius: 'var(--radius-md, 10px)',
              border: '1px solid var(--border-subtle, #DCE8EE)',
              boxShadow: '0 12px 30px -4px rgba(0, 0, 0, 0.2), 0 6px 12px -4px rgba(0, 0, 0, 0.08)',
              padding: '6px',
              zIndex: 99999,
              display: 'flex',
              flexDirection: 'column',
              gap: '2px',
              animation: 'actionMenuFadeIn 0.12s ease-out forwards',
            }}
            onClick={(e) => e.stopPropagation()}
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
                    {item.icon && typeof item.icon !== 'string' && <span style={{ fontSize: '14px', flexShrink: 0 }}>{item.icon}</span>}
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
                  {item.icon && typeof item.icon !== 'string' && <span style={{ fontSize: '14px', flexShrink: 0 }}>{item.icon}</span>}
                  <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>,
          document.body
        )}

      {/* Confirmation Modal for Destructive or Protected Actions */}
      {confirmItem &&
        mounted &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.65)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 99999,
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
                boxShadow: '0 20px 35px -10px rgba(0,0,0,0.4)',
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
                    fontWeight: 700,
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
          </div>,
          document.body
        )}
    </>
  );
}
