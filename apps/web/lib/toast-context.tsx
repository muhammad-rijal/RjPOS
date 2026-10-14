'use client';

import React, { createContext, useContext, useState, useCallback, ReactNode, useEffect } from 'react';
import { useI18n } from './i18n';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  duration?: number;
  createdAt: number;
}

interface ToastContextType {
  toasts: ToastItem[];
  showToast: (
    typeOrMessage: ToastType | string,
    messageOrType?: string | ToastType,
    title?: string,
    duration?: number
  ) => string;
  dismissToast: (id: string) => void;
  clearAllToasts: () => void;
  toast: {
    success: (message: string, title?: string, duration?: number) => string;
    error: (message: string, title?: string, duration?: number) => string;
    warning: (message: string, title?: string, duration?: number) => string;
    info: (message: string, title?: string, duration?: number) => string;
  };
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

// Global event bus for non-react triggers (e.g. inside api.ts interceptor)
type ToastEventDetail = { type: ToastType; message: string; title?: string; duration?: number };

export function emitGlobalToast(type: ToastType, message: string, title?: string, duration?: number) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<ToastEventDetail>('rjpos:toast', {
        detail: { type, message, title, duration },
      })
    );
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearAllToasts = useCallback(() => {
    setToasts([]);
  }, []);

  const showToast = useCallback(
    (
      typeOrMessage: ToastType | string,
      messageOrType?: string | ToastType,
      title?: string,
      duration?: number
    ) => {
      const validTypes: ToastType[] = ['success', 'error', 'warning', 'info'];
      let effectiveType: ToastType = 'info';
      let effectiveMessage = '';

      if (validTypes.includes(typeOrMessage as ToastType)) {
        effectiveType = typeOrMessage as ToastType;
        effectiveMessage = (messageOrType as string) || '';
      } else if (validTypes.includes(messageOrType as ToastType)) {
        effectiveType = messageOrType as ToastType;
        effectiveMessage = typeOrMessage;
      } else {
        effectiveMessage = typeOrMessage;
      }

      const id = 'toast_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
      const effectiveDuration = duration ?? (effectiveType === 'error' ? 6000 : 4000);

      const newToast: ToastItem = {
        id,
        type: effectiveType,
        title,
        message: effectiveMessage,
        duration: effectiveDuration,
        createdAt: Date.now(),
      };

      setToasts((prev) => [newToast, ...prev.slice(0, 4)]); // Keep max 5 toasts visible

      if (effectiveDuration > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, effectiveDuration);
      }

      return id;
    },
    [dismissToast]
  );

  // Listen for global custom events from api.ts
  useEffect(() => {
    const handleGlobalToast = (e: Event) => {
      const customEvent = e as CustomEvent<ToastEventDetail>;
      if (customEvent.detail) {
        const { type, message, title, duration } = customEvent.detail;
        showToast(type, message, title, duration);
      }
    };

    window.addEventListener('rjpos:toast', handleGlobalToast);
    return () => window.removeEventListener('rjpos:toast', handleGlobalToast);
  }, [showToast]);

  const toast = {
    success: (msg: string, title?: string, dur?: number) => showToast('success', msg, title, dur),
    error: (msg: string, title?: string, dur?: number) => showToast('error', msg, title, dur),
    warning: (msg: string, title?: string, dur?: number) => showToast('warning', msg, title, dur),
    info: (msg: string, title?: string, dur?: number) => showToast('info', msg, title, dur),
  };

  return (
    <ToastContext.Provider value={{ toasts, showToast, dismissToast, clearAllToasts, toast }}>
      {children}
      {/* Global Topmost Toast Viewport (z-index: 1000000 - topmost layer above all modals) */}
      <div
        className="global-toast-viewport"
        aria-live="polite"
        role="region"
        style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 1000000,
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          maxWidth: '420px',
          width: 'calc(100vw - 40px)',
          pointerEvents: 'none',
        }}
      >
        {toasts.map((t) => (
          <ToastCard key={t.id} item={t} onDismiss={() => dismissToast(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  let locale = 'en';
  try {
    const i18n = useI18n();
    locale = i18n.locale;
  } catch {
    // fallback
  }

  const getIcon = () => {
    switch (item.type) {
      case 'success':
        return '✓';
      case 'error':
        return '✕';
      case 'warning':
        return '⚠️';
      case 'info':
      default:
        return 'ℹ️';
    }
  };

  const getStyleProps = () => {
    switch (item.type) {
      case 'success':
        return {
          borderColor: 'var(--color-success, #10B981)',
          iconBg: 'rgba(16, 185, 129, 0.15)',
          iconColor: 'var(--color-success, #10B981)',
          defaultTitle: locale === 'id' ? 'Berhasil' : 'Success',
        };
      case 'error':
        return {
          borderColor: 'var(--color-danger, #EF4444)',
          iconBg: 'rgba(239, 68, 68, 0.15)',
          iconColor: 'var(--color-danger, #EF4444)',
          defaultTitle: locale === 'id' ? 'Terjadi Kesalahan' : 'Error Occurred',
        };
      case 'warning':
        return {
          borderColor: 'var(--color-warning, #F59E0B)',
          iconBg: 'rgba(245, 158, 11, 0.15)',
          iconColor: 'var(--color-warning, #F59E0B)',
          defaultTitle: locale === 'id' ? 'Peringatan' : 'Warning',
        };
      case 'info':
      default:
        return {
          borderColor: 'var(--brand-ocean, #258DCB)',
          iconBg: 'rgba(37, 141, 203, 0.15)',
          iconColor: 'var(--brand-ocean, #258DCB)',
          defaultTitle: locale === 'id' ? 'Informasi' : 'Information',
        };
    }
  };

  const styles = getStyleProps();

  return (
    <div
      className={`toast-item-card toast-${item.type}`}
      style={{
        pointerEvents: 'auto',
        background: 'var(--bg-surface, #FFFFFF)',
        color: 'var(--text-main, #102B3F)',
        borderRadius: 'var(--radius-md, 10px)',
        padding: '14px 16px',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.18), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
        border: '1px solid var(--border-subtle, rgba(145, 188, 207, 0.2))',
        borderLeft: `4px solid ${styles.borderColor}`,
        display: 'flex',
        alignItems: 'flex-start',
        gap: '12px',
        animation: 'toastSlideIn 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Icon */}
      <div
        style={{
          width: '28px',
          height: '28px',
          borderRadius: '50%',
          background: styles.iconBg,
          color: styles.iconColor,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '13px',
          fontWeight: 800,
          flexShrink: 0,
          marginTop: '2px',
        }}
      >
        {getIcon()}
      </div>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <h5
          style={{
            margin: 0,
            fontSize: '13px',
            fontWeight: 700,
            color: 'var(--text-main, #102B3F)',
            lineHeight: 1.3,
          }}
        >
          {item.title || styles.defaultTitle}
        </h5>
        <p
          style={{
            margin: '4px 0 0 0',
            fontSize: '12.5px',
            color: 'var(--text-muted, #4B6E83)',
            lineHeight: 1.45,
            wordBreak: 'break-word',
          }}
        >
          {item.message}
        </p>
      </div>

      {/* Dismiss Button */}
      <button
        type="button"
        onClick={onDismiss}
        aria-label={locale === 'id' ? 'Tutup notifikasi' : 'Dismiss notification'}
        style={{
          background: 'none',
          border: 'none',
          color: 'var(--text-subtle, #7B9EAE)',
          cursor: 'pointer',
          padding: '2px 4px',
          fontSize: '14px',
          lineHeight: 1,
          borderRadius: '4px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: 0.7,
          transition: 'opacity 0.15s ease',
        }}
        onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
        onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.7')}
      >
        ✕
      </button>
    </div>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
