export type FavoriteSnapshot = { ids: readonly string[]; ready: boolean; busy: boolean; error: 'load' | 'save' | null };
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<unknown>; removeItem(key: string): Promise<unknown> };
type Entry = { snapshot: FavoriteSnapshot; revision: number; pending: number; loading?: Promise<void>; queue: Promise<void>; listeners: Set<() => void> };

/** Private device preferences. No social count, plan change or training evidence. */
export function createExerciseFavoritesStore(storage: Storage, validIds: ReadonlySet<string>) {
  const entries = new Map<string, Entry>(), retired = new Set<string>();
  const key = (owner: string) => {
    if (!owner.trim()) throw new Error('ACCOUNT_REQUIRED');
    return `forme.exercise-favorites.v1.${encodeURIComponent(owner)}`;
  };
  function entry(owner: string) {
    key(owner);
    let found = entries.get(owner);
    if (!found) { found = { snapshot: { ids: [], ready: false, busy: false, error: null }, revision: 0, pending: 0, queue: Promise.resolve(), listeners: new Set() }; entries.set(owner, found); }
    return found;
  }
  const publish = (target: Entry, next: FavoriteSnapshot) => { target.snapshot = next; target.listeners.forEach(listener => listener()); };
  function load(owner: string): Promise<void> {
    if (retired.has(owner)) return Promise.resolve();
    const target = entry(owner);
    if (target.snapshot.ready && target.snapshot.error !== 'load') return Promise.resolve();
    if (target.loading) return target.loading;
    const revision = target.revision;
    target.loading = storage.getItem(key(owner)).then(raw => {
      let ids: string[] = [];
      if (raw !== null) {
        if (raw.length > 24000) throw new Error('INVALID_FAVORITES');
        const value = JSON.parse(raw);
        if (value?.version !== 1 || value.owner !== owner || !Array.isArray(value.ids) || value.ids.length > 200 || value.ids.some((id: unknown) => typeof id !== 'string' || !/^[a-z0-9_-]{1,100}$/i.test(id))) throw new Error('INVALID_FAVORITES');
        ids = [...new Set<string>(value.ids)].filter(id => validIds.has(id));
      }
      if (!retired.has(owner) && revision === target.revision) publish(target, { ids, ready: true, busy: false, error: null });
    }).catch(() => { if (!retired.has(owner) && revision === target.revision) publish(target, { ...target.snapshot, ready: true, error: 'load' }); }).finally(() => { target.loading = undefined; });
    return target.loading;
  }
  return {
    snapshot: (owner: string) => entry(owner).snapshot,
    subscribe(owner: string, listener: () => void) { const target = entry(owner); target.listeners.add(listener); return () => { target.listeners.delete(listener); }; },
    load,
    async toggle(owner: string, exerciseId: string) {
      if (retired.has(owner)) throw new Error('ACCOUNT_DELETED');
      if (!validIds.has(exerciseId)) throw new Error('UNKNOWN_EXERCISE');
      await load(owner);
      const target = entry(owner);
      if (retired.has(owner)) throw new Error('ACCOUNT_DELETED');
      if (target.snapshot.error === 'load') throw new Error('FAVORITES_NOT_LOADED');
      target.revision += 1; target.pending += 1;
      publish(target, { ...target.snapshot, busy: true });
      const task = target.queue.then(async () => {
        if (retired.has(owner)) return;
        const ids = target.snapshot.ids.includes(exerciseId) ? target.snapshot.ids.filter(id => id !== exerciseId) : [...target.snapshot.ids, exerciseId];
        try {
          await storage.setItem(key(owner), JSON.stringify({ version: 1, owner, ids }));
          if (!retired.has(owner)) publish(target, { ids, ready: true, busy: true, error: null });
        } catch (error) {
          if (!retired.has(owner)) publish(target, { ...target.snapshot, error: 'save' });
          throw error;
        }
      }).finally(() => {
        target.pending -= 1;
        if (!retired.has(owner)) publish(target, { ...target.snapshot, busy: target.pending > 0 });
      });
      target.queue = task.catch(() => {});
      return task;
    },
    clear(owner: string) {
      const target = entry(owner); retired.add(owner); target.revision += 1;
      publish(target, { ids: [], ready: true, busy: false, error: null });
      const task = target.queue.catch(() => {}).then(() => storage.removeItem(key(owner))).then(() => {});
      target.queue = task.catch(() => {});
      return task;
    },
  };
}
