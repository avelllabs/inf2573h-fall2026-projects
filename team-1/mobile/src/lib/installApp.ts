import { Platform } from 'react-native';
import { create } from 'zustand';

import { posthog } from '@/lib/posthog';

// Installing the website as an app, so it opens full screen without the address bar.
// Chrome and Edge hand the page an install prompt to show. iPhones and iPads never do, so people get steps.

export type InstallWay = 'prompt' | 'ios' | 'open-safari' | 'mac-safari' | 'none';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
type InstallWindow = Window & { __fridgepalInstall?: InstallEvent | null };

const HIDE_KEY = 'fridgepal-install-hidden';
const HIDE_DAYS = 14;

export function detectInstallWay(ua: string, touchPoints: number, hasPrompt: boolean): InstallWay {
  // iPads say they are Macs; only they have a touch screen.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  if (ios) return /FBAN|FBAV|Instagram|Line\/|LinkedInApp|GSA\//.test(ua) ? 'open-safari' : 'ios';
  if (hasPrompt) return 'prompt';
  if (/Macintosh/.test(ua) && /Version\/(1[7-9]|[2-9]\d)[\d.]* Safari/.test(ua)) return 'mac-safari';
  return 'none';
}

export function isInstalled(): boolean {
  if (Platform.OS !== 'web') return true;
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

// In the installed iPhone app an emailed link opens Safari, which can't sign this app in.
export const emailLinkLeavesApp = () =>
  Platform.OS === 'web' && isInstalled() && detectInstallWay(navigator.userAgent, navigator.maxTouchPoints, false) === 'ios';

const hiddenRecently = () => {
  try {
    return Date.now() - Number(localStorage.getItem(HIDE_KEY) ?? 0) < HIDE_DAYS * 86400000;
  } catch {
    return false;
  }
};

interface InstallState { way: InstallWay; hidden: boolean; refresh(): void; hide(): void; install(): Promise<void> }

export const useInstallStore = create<InstallState>((set) => ({
  way: 'none',
  hidden: true,
  refresh: () => {
    const way = isInstalled() ? 'none' : detectInstallWay(navigator.userAgent, navigator.maxTouchPoints, Boolean((window as InstallWindow).__fridgepalInstall));
    set({ way, hidden: hiddenRecently() });
  },
  hide: () => {
    try { localStorage.setItem(HIDE_KEY, String(Date.now())); } catch { /* shows again next visit */ }
    posthog?.capture('install_prompt_hidden');
    set({ hidden: true });
  },
  install: async () => {
    const w = window as InstallWindow;
    const event = w.__fridgepalInstall;
    if (!event) return;
    // The browser allows each prompt to be used once.
    w.__fridgepalInstall = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    posthog?.capture('install_prompt_answered', { outcome });
    set({ way: 'none' });
  },
}));

export function startInstallWatch(): () => void {
  if (Platform.OS !== 'web') return () => {};
  const { refresh } = useInstallStore.getState();
  const done = () => { posthog?.capture('app_installed'); useInstallStore.setState({ way: 'none' }); };
  refresh();
  window.addEventListener('fridgepal-install-ready', refresh);
  window.addEventListener('appinstalled', done);
  return () => {
    window.removeEventListener('fridgepal-install-ready', refresh);
    window.removeEventListener('appinstalled', done);
  };
}

export function installSteps(way: InstallWay): string {
  switch (way) {
    case 'ios': return 'Tap the Share button, then “Add to Home Screen”. Open FridgePal from its new icon.';
    case 'open-safari': return 'Open this page in Safari first. Then tap Share and “Add to Home Screen”.';
    case 'mac-safari': return 'In the menu bar, choose File, then “Add to Dock”.';
    default: return 'Opens full screen, with no address bar.';
  }
}
