'use client';
import { useLayoutEffect } from 'react';
import { usePathname } from 'next/navigation';
import bundle from '@/lib/design-overrides.json';
import { applyAll, applyTheme, isDark, type DesignBundle } from '@/lib/design-apply';

const DATA = bundle as DesignBundle;

/**
 * Paints the published Edit page changes onto every page, in every environment. Read-only: the
 * editor itself only ships in development. Re-applies after React re-renders and on theme changes.
 */
export function DesignOverrides() {
  const path = usePathname();
  // Layout effect: paint before the browser shows the new route, so nothing visibly jumps.
  useLayoutEffect(() => {
    // In development the editor paints from this browser's own edits instead.
    if (process.env.NODE_ENV === 'development') return;
    const list = DATA.pages[path] || [];
    const paint = () => {
      applyTheme(isDark() ? DATA.theme.dark : DATA.theme.light);
      if (list.length) applyAll(list);
    };
    paint();
    const body = new MutationObserver(paint);
    if (list.length)
      body.observe(document.body, { childList: true, subtree: true, characterData: true });
    const html = new MutationObserver(paint);
    html.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', paint);
    return () => {
      body.disconnect();
      html.disconnect();
      window.removeEventListener('resize', paint);
    };
  }, [path]);
  return null;
}
