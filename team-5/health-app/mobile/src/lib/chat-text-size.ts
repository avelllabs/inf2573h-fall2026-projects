export const chatTextSizes = ['small', 'default', 'large', 'extraLarge'] as const;
export type ChatTextSize = typeof chatTextSizes[number];
export const chatTextPoints: Record<ChatTextSize, number> = { small: 14, default: 16, large: 18, extraLarge: 20 };
export function parseChatTextSize(value: unknown): ChatTextSize {
  return chatTextSizes.includes(value as ChatTextSize) ? value as ChatTextSize : 'default';
}
export type ChatTextSnapshot = { size: ChatTextSize; ready: boolean; error: 'load' | 'save' | null };
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<unknown>; removeItem?(key: string): Promise<unknown> };
type Entry = { snapshot: ChatTextSnapshot; revision: number; loading?: Promise<void>; queue: Promise<void>; listeners: Set<() => void> };
/** Device-local, account-isolated values; failed writes never silently change the saved preference. */
export function createChatTextStore(storage: Storage) {
  const entries = new Map<string, Entry>();
  const retired = new Set<string>();
  const key = (account: string) => { if (!account.trim()) throw new Error('ACCOUNT_REQUIRED'); return `form.chat-text.v1.${encodeURIComponent(account)}`; };
  function entry(account: string) {
    key(account); let found = entries.get(account);
    if (!found) { found = { snapshot: { size: 'default', ready: false, error: null }, revision: 0, queue: Promise.resolve(), listeners: new Set() }; entries.set(account, found); }
    return found;
  }
  const publish = (target: Entry, snapshot: ChatTextSnapshot) => { target.snapshot = snapshot; target.listeners.forEach(listener => listener()); };
  return {
    snapshot: (account: string) => entry(account).snapshot,
    subscribe(account: string, listener: () => void) { const target = entry(account); target.listeners.add(listener); return () => { target.listeners.delete(listener); }; },
    load(account: string) {
      if (retired.has(account)) return Promise.resolve();
      const target = entry(account); if (target.snapshot.ready) return Promise.resolve(); if (target.loading) return target.loading;
      const revision = target.revision;
      target.loading = storage.getItem(key(account)).then(raw => {
        let size: ChatTextSize = 'default'; try { const value = raw ? JSON.parse(raw) : null; if (value?.version === 1) size = parseChatTextSize(value.size); } catch { /* Old or damaged settings use the readable default. */ }
        if (revision === target.revision) publish(target, { size, ready: true, error: null });
      }).catch(() => { if (revision === target.revision) publish(target, { ...target.snapshot, ready: true, error: 'load' }); }).finally(() => { target.loading = undefined; });
      return target.loading;
    },
    save(account: string, value: ChatTextSize) {
      if (retired.has(account)) return Promise.reject(new Error('ACCOUNT_DELETED'));
      if (!chatTextSizes.includes(value)) return Promise.reject(new Error('INVALID_CHAT_TEXT_SIZE'));
      const target = entry(account); target.revision += 1;
      const operation = target.queue.then(async () => {
        if (retired.has(account)) return;
        try { await storage.setItem(key(account), JSON.stringify({ version: 1, size: value })); if (!retired.has(account)) publish(target, { size: value, ready: true, error: null }); }
        catch (error) { if (!retired.has(account)) publish(target, { ...target.snapshot, ready: true, error: 'save' }); throw error; }
      }); target.queue = operation.catch(() => {}); return operation;
    },
    clear(account: string) {
      retired.add(account); const target = entry(account); target.revision += 1;
      publish(target, { size: 'default', ready: true, error: null });
      const operation = target.queue.catch(() => {}).then(async () => {
        if (!storage.removeItem) throw new Error('DEVICE_CLEANUP_UNAVAILABLE');
        await storage.removeItem(key(account));
        publish(target, { size: 'default', ready: true, error: null });
      });
      target.queue = operation.catch(() => {}); return operation;
    },
  };
}
