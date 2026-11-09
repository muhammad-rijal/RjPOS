'use client';

import { useEffect } from 'react';

/**
 * NumericInputGuard
 * 
 * Solves the classic UX issue where number/currency inputs have an initial or fallback '0'
 * that gets prepended when typing (e.g. typing 1000 turns into 01000).
 * 
 * Features:
 * 1. Focus Auto-Selection: When any numeric input with value '0' is focused, it automatically
 *    selects the '0' so the user's keystroke immediately replaces it.
 * 2. Keydown Guard: If an input has strictly '0' and the user presses digits 1-9, it ensures
 *    the '0' is selected/replaced. If the user presses Backspace or Delete on '0', it clears it.
 * 3. Leading Zero Sanitization: Intercepts input events so values like '01' or '01000' automatically
 *    collapse to '1' or '1000', while preserving pure '0' and decimals like '0.5'.
 */
function setNativeInputValue(target: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
  if (descriptor?.set) {
    descriptor.set.call(target, value);
  } else {
    target.value = value;
  }
}

export function NumericInputGuard() {
  useEffect(() => {
    function isNumericInput(target: EventTarget | null): target is HTMLInputElement {
      if (!(target instanceof HTMLInputElement)) return false;
      const type = target.type?.toLowerCase();
      const inputMode = target.getAttribute('inputmode')?.toLowerCase();
      return (
        type === 'number' ||
        inputMode === 'numeric' ||
        inputMode === 'decimal' ||
        target.dataset.numeric === 'true'
      );
    }

    // 1. Auto-select '0' when focused
    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (isNumericInput(target)) {
        if (target.value === '0') {
          // Microtask delay to ensure mouseup doesn't cancel selection
          setTimeout(() => {
            if (document.activeElement === target && target.value === '0') {
              try {
                target.select();
              } catch (_) {
                // Ignore if select not supported on mobile
              }
            }
          }, 30);
        }
      }
    };

    // 2. Prevent mouseup from deselecting if freshly focused with '0'
    const handleMouseUp = (e: MouseEvent) => {
      const target = e.target;
      if (isNumericInput(target) && target.value === '0') {
        setTimeout(() => {
          if (document.activeElement === target && target.value === '0') {
            try {
              target.select();
            } catch (_) {}
          }
        }, 10);
      }
    };

    // 3. Keydown replacement on '0'
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (isNumericInput(target)) {
        if (target.value === '0') {
          // If pressing any digit 0-9, select '0' so the new key replaces it cleanly
          if (/^[0-9]$/.test(e.key)) {
            try {
              target.select();
            } catch (_) {}
          }
          // If pressing Backspace or Delete on '0', clear it completely
          else if (e.key === 'Backspace' || e.key === 'Delete') {
            e.preventDefault();
            setNativeInputValue(target, '');
            target.dispatchEvent(new Event('input', { bubbles: true }));
            target.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      }
    };

    // 4. Input sanitization to prevent '01000' -> '1000'
    const handleInput = (e: Event) => {
      const target = e.target;
      if (isNumericInput(target)) {
        const val = target.value;
        if (val.length > 1 && /^0[0-9]/.test(val) && !val.startsWith('0.')) {
          const clean = val.replace(/^0+/, '') || '0';
          setNativeInputValue(target, clean);
          target.dispatchEvent(new Event('input', { bubbles: true }));
          target.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    };

    window.addEventListener('focusin', handleFocusIn, true);
    window.addEventListener('mouseup', handleMouseUp, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('input', handleInput, true);

    return () => {
      window.removeEventListener('focusin', handleFocusIn, true);
      window.removeEventListener('mouseup', handleMouseUp, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('input', handleInput, true);
    };
  }, []);

  return null;
}

