/** Every browser-storage key in one place, so the format is never spelled twice. */
export const keys = {
  workspace: (id: string) => `grid:${id}`,
  account: 'grid:account',
  sample: 'grid:sample',
  theme: 'grid:theme',
  discover: (id: string) => `grid:discover:${id}`,
} as const;
/** The demo user everyone lands in from "Try our demo today": Alex, a Pro member a couple of months in. */
export const DEMO_ACCOUNT = 'alex@grid-demo.example';
export const DEMO_NAME = 'Alex';
export function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
export function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
/** True when this browser already holds a set-up workspace for the account. */
export function hasRealWorkspace(id: string) {
  const w = readJson<{ profile?: { onboarded?: boolean }; people?: unknown[] }>(keys.workspace(id));
  return Boolean(w?.profile?.onboarded && w?.people?.length);
}
