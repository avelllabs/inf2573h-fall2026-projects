import React, { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

type PreviewDevice = 'iphone' | 'pixel';
export type AppleDesign = {
  isAppleDesign: boolean;
  reducedTransparency: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
};
const initial: AppleDesign = { isAppleDesign: Platform.OS === 'ios', reducedTransparency: true, reducedMotion: true, highContrast: false };
const AppleDesignContext = createContext<AppleDesign>(initial);

// A preview changes presentation only. It never changes platform APIs or account data.
export function AppleDesignProvider({ children, initialPreviewDevice }: { children: React.ReactNode; initialPreviewDevice?: PreviewDevice }) {
  return Platform.OS === 'web' ? <WebDesignProvider initialPreviewDevice={initialPreviewDevice}>{children}</WebDesignProvider> : <NativeDesignProvider>{children}</NativeDesignProvider>;
}

const serverSnapshot: AppleDesign = { isAppleDesign: false, reducedTransparency: false, reducedMotion: true, highContrast: false };
let webSnapshot = serverSnapshot;
let previewDevice: PreviewDevice | undefined;
const mediaQueries = ['(prefers-reduced-motion: reduce)', '(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)', '(forced-colors: active)'];
function readWebSnapshot() {
  if (typeof window === 'undefined') return serverSnapshot;
  if (!previewDevice) {
    const value = new URLSearchParams(window.location.search).get('formDevice');
    if (value === 'iphone' || value === 'pixel') previewDevice = value;
  }
  const [motion, transparency, contrast, forced] = mediaQueries.map(query => window.matchMedia(query).matches);
  const next: AppleDesign = { isAppleDesign: previewDevice === 'iphone', reducedMotion: motion, reducedTransparency: transparency || forced, highContrast: contrast || forced };
  if (Object.keys(next).some(key => next[key as keyof AppleDesign] !== webSnapshot[key as keyof AppleDesign])) webSnapshot = next;
  return webSnapshot;
}
function subscribeWeb(onChange: () => void) {
  const preferences = mediaQueries.map(query => window.matchMedia(query));
  const receive = (event: MessageEvent) => {
    if (event.origin !== window.location.origin || event.source !== window.parent || !event.data || event.data.type !== 'form-device-preview') return;
    if (event.data.device === 'iphone' || event.data.device === 'pixel') { previewDevice = event.data.device; onChange(); }
  };
  preferences.forEach(preference => preference.addEventListener('change', onChange));
  window.addEventListener('message', receive);
  if (window.parent !== window) window.parent.postMessage({ type: 'form-device-preview-ready' }, window.location.origin);
  return () => { preferences.forEach(preference => preference.removeEventListener('change', onChange)); window.removeEventListener('message', receive); };
}
function WebDesignProvider({ children, initialPreviewDevice }: { children: React.ReactNode; initialPreviewDevice?: PreviewDevice }) {
  const snapshot = useSyncExternalStore(subscribeWeb, readWebSnapshot, () => serverSnapshot);
  return <AppleDesignContext.Provider value={initialPreviewDevice ? { ...snapshot, isAppleDesign: initialPreviewDevice === 'iphone' } : snapshot}>{children}</AppleDesignContext.Provider>;
}
function NativeDesignProvider({ children }: { children: React.ReactNode }) {
  const [accessibility, setAccessibility] = useState({ reducedTransparency: true, reducedMotion: true, highContrast: false });
  useEffect(() => {
    let mounted = true;
    const set = (key: keyof typeof accessibility, value: boolean) => { if (mounted) setAccessibility(current => ({ ...current, [key]: value })); };
    // Subscribe before the asynchronous queries; do not let an older query overwrite a new event.
    const changed = { reducedTransparency: false, reducedMotion: false, highContrast: false };
    const subscriptions = [
      AccessibilityInfo.addEventListener('reduceMotionChanged', value => { changed.reducedMotion = true; set('reducedMotion', value); }),
    ];
    // Motion preferences are available on both Android and iOS; glass preferences are iOS-only.
    if (Platform.OS === 'ios') {
      subscriptions.push(
        AccessibilityInfo.addEventListener('reduceTransparencyChanged', value => { changed.reducedTransparency = true; set('reducedTransparency', value); }),
        AccessibilityInfo.addEventListener('darkerSystemColorsChanged', value => { changed.highContrast = true; set('highContrast', value); }),
      );
      void AccessibilityInfo.isReduceTransparencyEnabled().then(value => { if (!changed.reducedTransparency) set('reducedTransparency', value); }).catch(() => {});
      void AccessibilityInfo.isDarkerSystemColorsEnabled().then(value => { if (!changed.highContrast) set('highContrast', value); }).catch(() => {});
    }
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (!changed.reducedMotion) set('reducedMotion', value); }).catch(() => {});
    return () => { mounted = false; subscriptions.forEach(subscription => subscription.remove()); };
  }, []);
  return <AppleDesignContext.Provider value={{ ...accessibility, isAppleDesign: Platform.OS === 'ios' }}>{children}</AppleDesignContext.Provider>;
}

export function useAppleDesign() { return useContext(AppleDesignContext); }
