'use client';

import React from 'react';
import { ModalPortal } from './Modal';
import { useI18n } from '@/lib/i18n';

export interface ConfirmationModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onConfirm: () => void | Promise<void>;
  title?: string;
  message?: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  hideCancel?: boolean;
  variant?: 'danger' | 'warning' | 'primary' | 'success';
  icon?: React.ReactNode;
  isLoading?: boolean;
  zIndex?: number;
}

export function ConfirmationModal({
  isOpen,
  onClose,
  onCancel,
  onConfirm,
  title,
  message,
  description,
  confirmLabel,
  cancelLabel,
  hideCancel = false,
  variant = 'danger',
  icon,
  isLoading = false,
  zIndex = 100001,
}: ConfirmationModalProps) {
  const { t } = useI18n();
  const handleClose = onCancel || onClose || (() => {});

  if (!isOpen) return null;

  const getVariantStyles = () => {
    switch (variant) {
      case 'danger':
        return {
          iconBg: 'var(--color-danger-bg)',
          iconColor: 'var(--color-danger)',
          defaultIcon: (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <line x1="10" y1="11" x2="10" y2="17" />
              <line x1="14" y1="11" x2="14" y2="17" />
            </svg>
          ),
          btnClass: 'btn btn-danger',
        };
      case 'warning':
        return {
          iconBg: 'rgba(234, 179, 8, 0.12)',
          iconColor: 'var(--color-warning)',
          defaultIcon: (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          ),
          btnClass: 'btn btn-warning',
        };
      case 'success':
        return {
          iconBg: 'rgba(34, 197, 94, 0.12)',
          iconColor: '#22C55E',
          defaultIcon: (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          ),
          btnClass: 'btn btn-success',
        };
      default:
        return {
          iconBg: 'var(--color-info-bg)',
          iconColor: 'var(--brand-ocean)',
          defaultIcon: (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          ),
          btnClass: 'btn btn-primary',
        };
    }
  };

  const vStyle = getVariantStyles();

  return (
    <ModalPortal isOpen={isOpen} onClose={isLoading ? undefined : handleClose} zIndex={zIndex}>
      <div
        className="modal-card"
        style={{
          maxWidth: '440px',
          width: '92vw',
          padding: '24px',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: '16px',
          border: '1px solid var(--border-strong)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
          margin: 'auto',
          animation: 'fadeInScale 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              backgroundColor: vStyle.iconBg,
              color: vStyle.iconColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {icon || vStyle.defaultIcon}
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <h3
              style={{
                fontSize: '17px',
                fontWeight: 700,
                color: 'var(--text-main)',
                margin: '0 0 8px',
                lineHeight: 1.3,
              }}
            >
              {title || t('common.confirm')}
            </h3>
            <div
              style={{
                fontSize: '13.5px',
                color: 'var(--text-muted)',
                lineHeight: 1.55,
                margin: 0,
              }}
            >
              {message || description || t('common.confirmDesc')}
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '10px',
            marginTop: '24px',
            paddingTop: '16px',
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          {!hideCancel && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleClose}
              disabled={isLoading}
              style={{ minWidth: '90px' }}
            >
              {cancelLabel || t('common.cancel')}
            </button>
          )}
          <button
            type="button"
            className={vStyle.btnClass}
            onClick={onConfirm}
            disabled={isLoading}
            style={{ minWidth: '100px', fontWeight: 700 }}
          >
            {isLoading ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="spinner spinner-sm" style={{ width: '14px', height: '14px', borderWidth: '2px' }} />
                {t('common.processing')}
              </span>
            ) : (
              confirmLabel || t('common.confirm')
            )}
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
