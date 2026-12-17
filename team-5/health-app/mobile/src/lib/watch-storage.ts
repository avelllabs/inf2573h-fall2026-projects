/** Small protected items with an atomic pointer; interrupted writes retain the last complete record. */
export type WatchKeyStore = { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; remove(key: string): Promise<void> };
type Ref = { generation: string; count: number };
type Manifest = { version: 1; active: Ref | null; garbage: Ref[] };
export function createWatchStorage(store: WatchKeyStore, uuid: () => string) {
  const key = (owner: string) => {
    if (!/^[a-f0-9-]{36}$/i.test(owner)) throw new Error('Invalid watch account.');
    return `forme.watch.v1.${owner}`;
  };
  const validRef = (r: Ref) => r && /^[a-f0-9-]{36}$/i.test(r.generation) && Number.isInteger(r.count) && r.count > 0 && r.count <= 1000;
  const manifest = async (name: string): Promise<Manifest> => {
    const raw = await store.get(name); if (raw === null) return { version: 1, active: null, garbage: [] };
    const v = JSON.parse(raw) as Manifest;
    if (v.version !== 1 || (v.active !== null && !validRef(v.active)) || !Array.isArray(v.garbage) || v.garbage.length > 3 || !v.garbage.every(validRef)) throw new Error('The saved watch record is incomplete.');
    return v;
  };
  const removeRef = async (name: string, ref: Ref) => { for (let i = 0; i < ref.count; i++) await store.remove(`${name}.${ref.generation}.${i}`); };
  return {
    async read(owner: string): Promise<string | null> {
      const name = key(owner), m = await manifest(name); if (!m.active) return null;
      let raw = '';
      for (let i = 0; i < m.active.count; i++) {
        const part = await store.get(`${name}.${m.active.generation}.${i}`);
        if (part === null || part.length > 400) throw new Error('The saved watch record is incomplete.');
        raw += part;
      }
      return raw;
    },
    async write(owner: string, raw: string | null) {
      const name = key(owner), previous = await manifest(name);
      // Delete tracked abandoned generations before accepting another write; failures remain retryable.
      for (const ref of previous.garbage) await removeRef(name, ref);
      previous.garbage = [];
      await store.set(name, JSON.stringify(previous));
      if (raw === null) {
        // Unlink the active record before deleting chunks. A partial erase remains
        // readable as absent and its tracked garbage can be retried after a crash.
        await store.set(name, JSON.stringify({ version: 1, active: null, garbage: previous.active ? [previous.active] : [] }));
        if (previous.active) await removeRef(name, previous.active);
        await store.remove(name); return;
      }
      if (raw.length > 360_000) throw new Error('The watch recovery record is too large.');
      const parts: string[] = [];
      for (let start = 0; start < raw.length;) {
        let end = Math.min(start + 400, raw.length);
        if (/[\uD800-\uDBFF]/.test(raw[end - 1] ?? '')) end--;
        parts.push(raw.slice(start, end)); start = end;
      }
      if (!parts.length) throw new Error('Cannot save an empty watch record.');
      const next = { generation: uuid(), count: parts.length };
      // Register the staging generation before any data write so deletion can clean a power-cut orphan.
      await store.set(name, JSON.stringify({ ...previous, garbage: [next] }));
      for (let i = 0; i < parts.length; i++) await store.set(`${name}.${next.generation}.${i}`, parts[i]);
      const committed: Manifest = { version: 1, active: next, garbage: previous.active ? [previous.active] : [] };
      await store.set(name, JSON.stringify(committed));
      // Cleanup belongs to the next write. A cleanup failure must never make a committed result look unsaved.
    },
  };
}
