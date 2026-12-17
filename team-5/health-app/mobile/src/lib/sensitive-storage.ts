export type PrivateStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};
type Generation = { revision: string; count: number };
type Manifest = { format: 'private-chunks-v1'; current: Generation | null; pending: Generation | null };
const MAX_CHUNKS = 1024;

/** SecureStore has small platform-dependent item limits. All payload and journal
 * bytes go through the supplied encrypted store; no plaintext disk fallback.
 * The journal tracks an interrupted generation before its first chunk is written.
 */
export function createChunkedPrivateStorage(backing: PrivateStorage, revision: () => string): PrivateStorage {
  const queues = new Map<string, Promise<unknown>>();
  function run<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const task = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(operation);
    queues.set(key, task); return task;
  }
  function parse(raw: string | null): Manifest | null {
    if (raw === null) return null;
    const value = JSON.parse(raw);
    const valid = (item: Generation | null) => item === null || (typeof item?.revision === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(item.revision) && Number.isInteger(item.count) && item.count > 0 && item.count <= MAX_CHUNKS);
    if (value?.format !== 'private-chunks-v1' || !valid(value.current) || !valid(value.pending)) throw new Error('PRIVATE_STORAGE_INVALID');
    return value;
  }
  const chunkKey = (key: string, item: Generation, index: number) => `${key}.${item.revision}.${index}`;
  async function erase(key: string, item: Generation | null) {
    if (item) for (let i = 0; i < item.count; i++) await backing.removeItem(chunkKey(key, item, i));
  }
  return {
    getItem: key => run(key, async () => {
      const state = parse(await backing.getItem(key));
      if (!state?.current) return null;
      const chunks: string[] = [];
      for (let i = 0; i < state.current.count; i++) {
        const chunk = await backing.getItem(chunkKey(key, state.current, i));
        if (chunk === null) throw new Error('PRIVATE_STORAGE_INCOMPLETE');
        chunks.push(chunk);
      }
      return chunks.join('');
    }),
    setItem: (key, value) => run(key, async () => {
      const chunks: string[] = [];
      for (let offset = 0; offset < value.length;) {
        let end = Math.min(offset + 400, value.length);
        if (end < value.length && /[\uD800-\uDBFF]/.test(value[end - 1])) end--;
        chunks.push(value.slice(offset, end)); offset = end;
      }
      if (!chunks.length) chunks.push('');
      if (chunks.length > MAX_CHUNKS) throw new Error('PRIVATE_STORAGE_TOO_LARGE');
      const previous = parse(await backing.getItem(key));
      // A failed cleanup is retried before allocating another generation.
      await erase(key, previous?.pending ?? null);
      const next = { revision: revision(), count: chunks.length };
      if (!/^[a-zA-Z0-9-]{1,80}$/.test(next.revision) || next.revision === previous?.current?.revision || next.revision === previous?.pending?.revision) throw new Error('PRIVATE_STORAGE_REVISION_INVALID');
      await backing.setItem(key, JSON.stringify({ format: 'private-chunks-v1', current: previous?.current ?? null, pending: next } satisfies Manifest));
      for (let i = 0; i < chunks.length; i++) await backing.setItem(chunkKey(key, next, i), chunks[i]);
      await backing.setItem(key, JSON.stringify({ format: 'private-chunks-v1', current: next, pending: previous?.current ?? null } satisfies Manifest));
      // The new payload is committed. Retain the pending pointer if cleanup fails,
      // so deletion/restart can still find every encrypted copy.
      try {
        await erase(key, previous?.current ?? null);
        await backing.setItem(key, JSON.stringify({ format: 'private-chunks-v1', current: next, pending: null } satisfies Manifest));
      } catch { /* The journal preserves retryable cleanup without losing the new value. */ }
    }),
    removeItem: key => run(key, async () => {
      const state = parse(await backing.getItem(key));
      await erase(key, state?.pending ?? null);
      await erase(key, state?.current ?? null);
      // Remove the journal last: partial deletion remains discoverable on retry.
      await backing.removeItem(key);
    }),
  };
}

/** Validate account binding before importing an old recovery copy. Callers queue
 * this together with writes/deletion, preventing a late migration after erasure.
 */
export async function migratePrivateItem(key: string, secure: PrivateStorage, legacy: PrivateStorage, validate: (raw: string) => unknown): Promise<string | null> {
  const secureKey = key + '.secure.v1';
  const current = await secure.getItem(secureKey);
  if (current !== null) {
    validate(current);
    await legacy.removeItem(key);
    return current;
  }
  const previous = await legacy.getItem(key);
  if (previous === null) return null;
  validate(previous);
  await secure.setItem(secureKey, previous);
  if (await secure.getItem(secureKey) !== previous) throw new Error('PRIVATE_STORAGE_VERIFY_FAILED');
  await legacy.removeItem(key);
  return previous;
}
