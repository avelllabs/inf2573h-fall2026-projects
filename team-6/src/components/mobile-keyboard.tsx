'use client';
import { useEffect } from 'react';

const TEXTY = new Set(['text', 'search', 'url', 'tel', 'number', 'date', 'datetime-local', '']);

/**
 * On touch devices the on-screen keyboard otherwise stays up until you tap somewhere neutral.
 * - "Done" (Enter) on a single-line field closes the keyboard instead of submitting the form,
 *   except on forms that opt in with data-enter-submits (log in / sign up).
 * - Scrolling the page while typing closes the keyboard too, like most native apps.
 * - Fields get enterKeyHint="done" so the key is labelled accordingly.
 */
export function MobileKeyboard() {
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    const field = (el: Element | null): HTMLInputElement | HTMLTextAreaElement | null =>
      el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
    const onFocus = (e: FocusEvent) => {
      const el = field(e.target as Element);
      if (el && !el.enterKeyHint) {
        const submits = el.form?.hasAttribute('data-enter-submits');
        el.enterKeyHint = submits ? 'go' : 'done';
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      const el = field(e.target as Element);
      if (!el || el instanceof HTMLTextAreaElement) return;
      if (!TEXTY.has(el.type)) return;
      if (el.form?.hasAttribute('data-enter-submits')) return;
      e.preventDefault();
      el.blur();
    };
    let startY = 0;
    const onTouchStart = (e: TouchEvent) => {
      startY = e.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      const el = field(document.activeElement);
      if (!el) return;
      const y = e.touches[0]?.clientY ?? 0;
      if (Math.abs(y - startY) < 12) return;
      if (el.contains(e.target as Node)) return;
      el.blur();
    };
    document.addEventListener('focusin', onFocus);
    document.addEventListener('keydown', onKey);
    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: true });
    return () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
    };
  }, []);
  return null;
}
