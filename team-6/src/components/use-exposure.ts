'use client';
import { useCallback, useEffect, useRef } from 'react';
import { createExposure, readSessionSeen, writeSessionSeen } from '@/lib/exposure';

/**
 * Returns `track(key)`, a ref callback for each recommendation element. `onExposed(key)` fires once
 * per key per tab session, after the element has been at least half on screen for a second while
 * the tab is visible. See src/lib/exposure.ts for the exact definition.
 */
export function useExposure(scope: string, onExposed: (key: string) => void) {
  const cb = useRef(onExposed);
  useEffect(() => {
    cb.current = onExposed;
  });
  const els = useRef(new Map<string, Element>());
  const keys = useRef(new WeakMap<Element, string>());
  const io = useRef<IntersectionObserver | null>(null);
  const ex = useRef<ReturnType<typeof createExposure> | null>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const seen = readSessionSeen(scope);
    const exposure = createExposure({
      seen,
      onExposed: (key) => {
        writeSessionSeen(scope, seen);
        cb.current(key);
      },
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (t) => window.clearTimeout(t as number),
    });
    ex.current = exposure;
    exposure.page(document.visibilityState === 'visible');
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          const key = keys.current.get(e.target);
          if (key) exposure.ratio(key, e.isIntersecting ? e.intersectionRatio : 0);
        }),
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    io.current = observer;
    els.current.forEach((el) => observer.observe(el));
    const onVis = () => exposure.page(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      observer.disconnect();
      io.current = null;
      ex.current = null;
    };
  }, [scope]);

  // One stable ref callback per key, so a re-render does not detach and re-attach the element
  // (which would restart the dwell timer).
  const refs = useRef(new Map<string, (el: Element | null) => void>());
  return useCallback((key: string) => {
    let fn = refs.current.get(key);
    if (!fn) {
      fn = (el: Element | null) => {
        const prev = els.current.get(key);
        if (prev && prev !== el) {
          io.current?.unobserve(prev);
          els.current.delete(key);
          ex.current?.gone(key);
        }
        if (el) {
          els.current.set(key, el);
          keys.current.set(el, key);
          io.current?.observe(el);
        }
      };
      refs.current.set(key, fn);
    }
    return fn;
  }, []);
}
