'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { soundSynthesizer } from './sound-synthesizer';

export interface UseBarcodeScannerOptions {
  onScan: (barcode: string) => void | Promise<void>;
  enabled?: boolean;
  minChars?: number;
  maxIntervalMs?: number;
  playSoundOnScan?: boolean;
}

export function useBarcodeScanner({
  onScan,
  enabled = true,
  minChars = 3,
  maxIntervalMs = 50,
  playSoundOnScan = true,
}: UseBarcodeScannerOptions) {
  const [lastScannedBarcode, setLastScannedBarcode] = useState<string | null>(null);
  const [scanTimestamp, setScanTimestamp] = useState<number | null>(null);

  const bufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const handleKeyDown = useCallback(
    async (event: KeyboardEvent) => {
      if (!enabled) return;

      const target = event.target as HTMLElement | null;
      
      // If user is typing in a standard multiline textarea, skip intercepting
      if (target?.tagName === 'TEXTAREA') {
        return;
      }

      const now = performance.now();
      const interval = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      // Clear existing reset timer
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }

      // If interval exceeds threshold and not the first key, reset buffer (it was human typing)
      if (bufferRef.current.length > 0 && interval > maxIntervalMs) {
        bufferRef.current = '';
      }

      if (event.key === 'Enter') {
        if (bufferRef.current.length >= minChars) {
          event.preventDefault();
          const cleanBarcode = bufferRef.current.trim();
          bufferRef.current = '';

          setLastScannedBarcode(cleanBarcode);
          setScanTimestamp(Date.now());

          if (playSoundOnScan) {
            soundSynthesizer.playScanSuccess();
          }

          try {
            await onScan(cleanBarcode);
          } catch (scanErr) {
            console.warn('Barcode onScan callback error:', scanErr);
            if (playSoundOnScan) {
              soundSynthesizer.playScanError();
            }
          }
        } else {
          bufferRef.current = '';
        }
        return;
      }

      // Ignore non-printable keys (Shift, Control, Alt, Meta, CapsLock, etc.)
      if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
        bufferRef.current += event.key;

        // Auto reset buffer if no Enter is pressed within 250ms
        timerRef.current = setTimeout(() => {
          bufferRef.current = '';
        }, 250);
      }
    },
    [enabled, minChars, maxIntervalMs, playSoundOnScan, onScan]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !enabled) return;

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [handleKeyDown, enabled]);

  return {
    lastScannedBarcode,
    scanTimestamp,
    clearLastScanned: () => setLastScannedBarcode(null),
  };
}
