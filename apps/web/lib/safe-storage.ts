'use client';

/**
 * Safe wrapper around browser localStorage to prevent QuotaExceededError
 * and SSR errors from crashing React components.
 */
export const safeLocalStorage = {
  getItem: (key: string): string | null => {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },

  setItem: (key: string, value: string): void => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      console.warn(`[safeLocalStorage] QuotaExceededError or write error for "${key}". Attempting recovery...`, error);
      try {
        // Critical keys to keep
        const criticalKeys = [
          'rjpos_access_token',
          'rjpos_user',
          'rjpos_active_outlet',
          'rjpos_active_warehouse',
          'rjpos_theme',
          'rjpos_preferred_lang',
        ];

        // 1. Remove non-critical storage entries first
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && !criticalKeys.includes(k)) {
            localStorage.removeItem(k);
          }
        }

        // 2. Retry set
        localStorage.setItem(key, value);
      } catch (retryError) {
        console.warn(`[safeLocalStorage] Could not persist key "${key}" even after cache cleanup.`, retryError);
      }
    }
  },

  removeItem: (key: string): void => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(key);
    } catch {}
  },
};
