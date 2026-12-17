export const companionShapes = ['pebble', 'sprout', 'spark'] as const;
export const companionPalettes = ['mist', 'sage', 'apricot', 'lilac'] as const;
export type CompanionAppearance = { shape: typeof companionShapes[number]; palette: typeof companionPalettes[number] };
export const defaultAppearance: CompanionAppearance = { shape: 'pebble', palette: 'mist' };
export function normalizeAppearance(value: unknown): CompanionAppearance {
  const data = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    shape: companionShapes.includes(data.shape as CompanionAppearance['shape']) ? data.shape as CompanionAppearance['shape'] : 'pebble',
    palette: companionPalettes.includes(data.palette as CompanionAppearance['palette']) ? data.palette as CompanionAppearance['palette'] : 'mist',
  };
}
export function appearanceKey(account: string) {
  if (!account.trim()) throw new Error('An account is required.');
  return `form.companion.v1.${encodeURIComponent(account)}`;
}
export function decodeAppearance(raw: string | null): CompanionAppearance {
  try { const data = raw ? JSON.parse(raw) : null; return data?.version === 1 ? normalizeAppearance(data) : { ...defaultAppearance }; }
  catch { return { ...defaultAppearance }; }
}
type Storage = { getItem: (key: string) => Promise<string | null>; setItem: (key: string, value: string) => Promise<unknown>; removeItem?: (key: string) => Promise<unknown> };
export type AppearanceSnapshot = { appearance: CompanionAppearance; ready: boolean; error: 'load' | 'save' | null };
type Entry = { snapshot: AppearanceSnapshot; revision: number; loading?: Promise<void>; queue: Promise<void>; listeners: Set<() => void> };

/** One isolated entry per account; writes are serialized and only confirmed values are published. */
export function createAppearanceStore(storage: Storage) {
  const entries = new Map<string, Entry>();
  const retired = new Set<string>();
  function entry(account: string) {
    appearanceKey(account);
    let result = entries.get(account);
    if (!result) { result = { snapshot: { appearance: { ...defaultAppearance }, ready: false, error: null }, revision: 0, queue: Promise.resolve(), listeners: new Set() }; entries.set(account, result); }
    return result;
  }
  function publish(target: Entry, snapshot: AppearanceSnapshot) { target.snapshot = snapshot; target.listeners.forEach(notify => notify()); }
  return {
    snapshot: (account: string) => entry(account).snapshot,
    subscribe(account: string, notify: () => void) { const target = entry(account); target.listeners.add(notify); return () => { target.listeners.delete(notify); }; },
    load(account: string) {
      if (retired.has(account)) return Promise.resolve();
      const target = entry(account);
      if (target.snapshot.ready) return Promise.resolve();
      if (target.loading) return target.loading;
      const revision = target.revision;
      target.loading = storage.getItem(appearanceKey(account)).then(raw => {
        if (revision === target.revision) publish(target, { appearance: decodeAppearance(raw), ready: true, error: null });
      }).catch(() => { if (revision === target.revision) publish(target, { ...target.snapshot, ready: true, error: 'load' }); }).finally(() => { target.loading = undefined; });
      return target.loading;
    },
    save(account: string, value: CompanionAppearance) {
      if (retired.has(account)) return Promise.reject(new Error('ACCOUNT_DELETED'));
      const target = entry(account); const appearance = normalizeAppearance(value); target.revision += 1;
      const operation = target.queue.then(async () => {
        if (retired.has(account)) return;
        try { await storage.setItem(appearanceKey(account), JSON.stringify({ version: 1, ...appearance })); if (!retired.has(account)) publish(target, { appearance, ready: true, error: null }); }
        catch (error) { if (!retired.has(account)) publish(target, { ...target.snapshot, ready: true, error: 'save' }); throw error; }
      });
      target.queue = operation.catch(() => {});
      return operation;
    },
    clear(account: string) {
      retired.add(account); const target = entry(account); target.revision += 1;
      publish(target, { appearance: { ...defaultAppearance }, ready: true, error: null });
      const operation = target.queue.catch(() => {}).then(async () => {
        if (!storage.removeItem) throw new Error('DEVICE_CLEANUP_UNAVAILABLE');
        await storage.removeItem(appearanceKey(account));
        publish(target, { appearance: { ...defaultAppearance }, ready: true, error: null });
      });
      target.queue = operation.catch(() => {}); return operation;
    },
  };
}
