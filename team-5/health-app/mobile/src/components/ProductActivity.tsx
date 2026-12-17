import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useSession } from '../lib/session';
import { recordAnalyticsEvent } from '../lib/product-analytics';

/** Mounted only inside the authenticated real app. No SDK, local queue or page names. */
export function ProductActivity() {
  const { session } = useSession();
  const account = session?.user.is_anonymous ? undefined : session?.user.id;
  useEffect(() => {
    if (!account) return;
    let disposed = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const visible = () => !disposed && AppState.currentState === 'active' &&
      (Platform.OS !== 'web' || typeof document === 'undefined' || document.visibilityState === 'visible');
    const stop = () => { if (timer) clearInterval(timer); timer = null; };
    const resume = () => {
      if (!visible()) { stop(); return; }
      if (timer) return;
      void recordAnalyticsEvent('form_app_opened', account);
      timer = setInterval(() => { if (visible()) void recordAnalyticsEvent('form_foreground_minute', account); else stop(); }, 60000);
    };
    const subscription = AppState.addEventListener('change', resume);
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', resume);
    resume();
    return () => { disposed = true; stop(); subscription.remove(); if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('visibilitychange', resume); };
  }, [account]);
  return null;
}
