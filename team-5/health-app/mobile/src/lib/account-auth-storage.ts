type Storage = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
};
type Exclusive = <T>(work: () => Promise<T>) => Promise<T>;
/** Browser credentials are tab-local memory only. Legacy persistent credentials
 * are removed before auth work, never imported. Only deletion tombstones may be
 * shared between tabs; they contain no token or health information.
 */
export function createMemoryAuthStorage(legacySessionKey: string, legacyStores: () => Storage[], retirementPrefix: string): Storage {
  const memory = new Map<string, string>();
  async function stores() {
    const result = legacyStores();
    for (const store of result) for (const key of [legacySessionKey, legacySessionKey + '-code-verifier', legacySessionKey + '-user']) await store.removeItem(key);
    return result;
  }
  return {
    getItem: async key => {
      const legacy = await stores();
      if (key.startsWith(retirementPrefix)) {
        for (const store of legacy) if (await store.getItem(key) === '1') return '1';
      }
      return memory.get(key) ?? null;
    },
    setItem: async (key, value) => {
      const legacy = await stores();
      if (key.startsWith(retirementPrefix)) {
        if (value !== '1') throw new Error('INVALID_RETIREMENT_MARKER');
        await legacy[0]?.setItem(key, value);
      }
      memory.set(key, value);
    },
    removeItem: async key => { await stores(); memory.delete(key); },
  };
}
const ownerPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function sessionOwner(text: string | null): string | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== 'object' || !('user' in value)) return null;
    const user = value.user;
    return user && typeof user === 'object' && 'id' in user && typeof user.id === 'string' ? user.id : null;
  } catch { return null; }
}

/** The SDK's documented storage interface is the only auth integration here.
 * All writes and owner-conditional deletion share one queue. Web callers also
 * supply a cross-tab Web Lock; no SDK signOut or private auth methods are used.
 */
export function createAccountAuthStorage(backing: Storage, sessionKey: string, options: { exclusive?: Exclusive; crossTab?: boolean; retirementPrefix?: string } = {}) {
  let queue: Promise<unknown> = Promise.resolve();
  const retired = new Set<string>(), listeners = new Set<(owner: string) => void>();
  const generationListeners = new Set<() => void>();
  const generationKey = sessionKey + '.generation';
  let knownGeneration: number | null = null;
  let localGeneration = 0;
  const retirementPrefix = options.retirementPrefix ?? sessionKey + '.deleted.';
  function generation(text: string | null): number {
    if (text === null) return 0;
    const value = Number(text);
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('AUTH_STORAGE_GENERATION_INVALID');
    return value;
  }
  function observedGeneration(value: number) {
    const changed = knownGeneration !== null && knownGeneration !== value;
    knownGeneration = value;
    if (changed) invalidateClients();
  }
  function invalidateClients() {
    localGeneration++; generationListeners.forEach(listener => listener());
  }
  function markRetired(owner: string) {
    if (retired.has(owner)) return;
    retired.add(owner); listeners.forEach(listener => listener(owner));
  }
  function run<T>(work: () => Promise<T>): Promise<T> {
    const operation = queue.catch(() => {}).then(() => options.exclusive ? options.exclusive(work) : work());
    queue = operation; return operation;
  }
  async function advanceGeneration(notify: boolean) {
    const next = generation(await backing.getItem(generationKey)) + 1;
    if (!Number.isSafeInteger(next)) throw new Error('AUTH_STORAGE_GENERATION_INVALID');
    await backing.setItem(generationKey, String(next));
    knownGeneration = next;
    if (notify) invalidateClients();
  }
  async function isRetired(owner: string) {
    if (retired.has(owner)) return true;
    if (await backing.getItem(retirementPrefix + owner) !== '1') return false;
    markRetired(owner); return true;
  }
  function createStorage() {
    // One adapter belongs to one SDK client. Once deletion advances the persisted
    // generation, even an old SDK's ownerless removeItem must fail before writing.
    let clientGeneration: number | null = null;
    const clientLocalGeneration = localGeneration;
    const current = async () => {
      if (clientLocalGeneration !== localGeneration) return false;
      const value = generation(await backing.getItem(generationKey));
      observedGeneration(value);
      if (clientLocalGeneration !== localGeneration) return false;
      if (clientGeneration === null) clientGeneration = value;
      return clientGeneration === value;
    };
    return {
    getItem: (key: string) => run(async () => {
      // A disposed client's initialization/refresh can still finish. Empty reads
      // and no-op removals let it settle without exposing the replacement token.
      if (!await current()) return null;
      const text = await backing.getItem(key), owner = key === sessionKey ? sessionOwner(text) : null;
      return owner && await isRetired(owner) ? null : text;
    }),
    setItem: (key: string, value: string) => run(async () => {
      if (!await current()) throw new Error('AUTH_CLIENT_RETIRED');
      const owner = key === sessionKey ? sessionOwner(value) : null;
      // Throw before writing: a late sign-in/refresh must not publish A over B.
      if (owner && await isRetired(owner)) throw new Error('ACCOUNT_DELETED');
      if (owner && owner !== sessionOwner(await backing.getItem(sessionKey))) {
        // Fence every owner transition, even before a deletion response arrives.
        // Commit the fence first: if it fails, B is not installed underneath A's
        // outstanding refresh/getUser/sign-out work. New SDK reads queue after B.
        await advanceGeneration(true);
      }
      await backing.setItem(key, value);
    }),
    removeItem: (key: string) => run(async () => { if (await current()) await backing.removeItem(key); }),
    };
  }
  return {
    createStorage,
    isRetired: (owner: string) => retired.has(owner),
    subscribe: (listener: (owner: string) => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    subscribeGeneration: (listener: () => void) => { generationListeners.add(listener); return () => { generationListeners.delete(listener); }; },
    observeStorageChange(key: string | null, value: string | null) {
      if (key === generationKey) { observedGeneration(generation(value)); return; }
      if (!key?.startsWith(retirementPrefix) || value !== '1') return;
      const owner = key.slice(retirementPrefix.length);
      if (ownerPattern.test(owner)) markRetired(owner);
    },
    retire(owner: string, beforeRemovingOwnedSession?: () => Promise<void>): Promise<void> {
      if (!ownerPattern.test(owner)) return Promise.reject(new Error('ACCOUNT_REQUIRED'));
      markRetired(owner);
      const operation = run(async () => {
        // Without a shared browser lock, never risk removing another tab's session.
        if (options.crossTab && !options.exclusive) throw new Error('AUTH_STORAGE_LOCK_UNAVAILABLE');
        await backing.setItem(retirementPrefix + owner, '1');
        await advanceGeneration(false);
        const text = await backing.getItem(sessionKey);
        if (text && !sessionOwner(text)) throw new Error('DEVICE_SESSION_CLEANUP_PENDING');
        if (sessionOwner(text) === owner) {
          // A new sign-in cannot commit while this callback and removal hold the lock.
          await beforeRemovingOwnedSession?.();
          await backing.removeItem(sessionKey);
        }
      });
      // Fence this process immediately, including when durable storage fails.
      // Queue retirement before rotating, so new clients hydrate after cleanup.
      invalidateClients();
      return operation;
    },
  };
}
