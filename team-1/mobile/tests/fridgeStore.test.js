import { beforeEach, expect, mock, test } from 'bun:test';

const storage = new Map();
const alerts = [];
mock.module('@react-native-async-storage/async-storage', () => ({ default: {
  getItem: async (key) => storage.get(key) ?? null,
  setItem: async (key, value) => { storage.set(key, value); },
  removeItem: async (key) => { storage.delete(key); },
} }));
mock.module('react-native', () => ({ Platform: { OS: 'ios' }, Alert: { alert: (...args) => alerts.push(args) } }));
mock.module('../src/lib/posthog.ts', () => ({ posthog: null }));
let recipeResponse;
mock.module('../src/lib/recipes.ts', () => ({ fetchAiRecipes: () => recipeResponse }));

let active = 'A';
let account = 'alice';
let override = () => undefined;
let rpcError = null;
const row = (id, name = id) => ({ id, name, category: 'produce', quantity: '1', best_by: '2026-11-01', created_at: '2026-10-01T12:00:00Z', amount_left: 1, status: 'active' });
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const result = (data, error = null) => ({ data, error, count: 0 });
function query(table) {
  const q = { table, filters: {}, operation: 'select', columns: '*', payload: null,
    select(columns = '*') { this.columns = columns; return this; },
    eq(key, value) { this.filters[key] = value; return this; },
    in() { return this; }, gte() { return this; }, limit() { return this; }, order() { return this; },
    insert(payload) { this.operation = 'insert'; this.payload = payload; return this; },
    update(payload) { this.operation = 'update'; this.payload = payload; return this; },
    delete() { this.operation = 'delete'; return this; },
    single() { return this; }, maybeSingle() { return this; },
    then(resolve, reject) { return Promise.resolve().then(() => override(this) ?? respond(this)).then(resolve, reject); },
  };
  return q;
}
function respond(q) {
  if (q.table === 'household_settings') return result({ active_household_id: active });
  if (q.table === 'households') return result({ id: q.filters.id, name: `Fridge ${q.filters.id}`, invite_code: 'ABCDEF12' });
  if (q.table === 'household_members') return result(q.columns.includes('households')
    ? ['A', 'B'].map((id) => ({ household_id: id, households: { id, name: `Fridge ${id}`, created_by: id === 'A' ? account : 'other' } }))
    : [{ user_id: account }]);
  if (q.table === 'items') {
    if (q.operation === 'insert') return result(Array.isArray(q.payload) ? q.payload.map((_, i) => row(`saved-${i}`)) : row('saved'));
    return q.columns === '*' ? result([row(`${q.filters.household_id}-${account}`)]) : result([]);
  }
  if (q.table === 'profiles') return q.columns === 'id, display_name' ? result([{ id: account, display_name: account }]) : result({ onboarded_at: '2026-10-01' });
  if (q.table === 'user_progress') return result({ xp: 10, level: 1, streak_days: 1, streak_freezes: 1, last_rescue_date: null });
  return result([]);
}
const client = { from: query, rpc: async (name, args) => {
  if (name === 'get_active_household') return result(active);
  if (rpcError) return result(null, rpcError);
  active = args.target_household_id ?? 'B';
  return result(active);
} };
mock.module('../src/lib/supabase.ts', () => ({ supabase: client }));
storage.set('fridgekeeper-storage', JSON.stringify({ version: 0, state: { items: [row('old-account-secret')], householdId: 'secret' } }));
const { useFridgeStore: store } = await import('../src/store/fridgeStore.ts');
const { useAuthStore: auth } = await import('../src/store/authStore.ts');
function signIn(id = 'alice') { account = id; auth.setState({ session: { user: { id } }, ready: true }); }
beforeEach(async () => {
  override = () => undefined; active = 'A'; rpcError = null; alerts.length = 0;
  signIn(); store.getState().resetLocal();
  await store.getState().syncFromServer();
});

test('late A load cannot replace B inventory or recipes', async () => {
  const slow = deferred();
  override = (q) => q.table === 'items' && q.columns === '*' && q.filters.household_id === 'A' ? slow.promise : undefined;
  const old = store.getState().syncFromServer();
  await tick();
  expect(await store.getState().selectHousehold('B')).toBeNull();
  expect(store.getState().items[0].id).toBe('B-alice');
  slow.resolve(result([row('stale-A')]));
  expect(await old).toBe(false);
  expect(store.getState().householdId).toBe('B');
  expect(store.getState().items[0].id).toBe('B-alice');
});

test('sign-out and account change clear data before loading; late callbacks are discarded', async () => {
  const slow = deferred();
  override = (q) => q.table === 'items' && q.operation === 'insert' ? slow.promise : undefined;
  const write = store.getState().addItems([{ name: 'Alice food', category: 'produce', quantity: '1', expiryDate: '2026-11-01' }]);
  auth.setState({ session: null });
  expect(store.getState().items).toEqual([]);
  signIn('bob'); await store.getState().syncFromServer();
  slow.resolve(result([row('alice-private-food')]));
  expect(await write).toBe(false);
  expect(store.getState().items[0].id).toBe('A-bob');
  expect(JSON.parse(storage.get('fridgekeeper-storage')).state).toEqual({});
});

test('hydration ignores both legacy and current account inventory caches', async () => {
  storage.set('fridgekeeper-storage', JSON.stringify({ version: 2, state: { items: [row('secret')], householdId: 'secret' } }));
  store.getState().resetLocal();
  await store.persist.rehydrate();
  expect(store.getState().items).toEqual([]);
  expect(store.getState().householdId).toBeNull();
});

test('failed selected-fridge load exposes error, blocks edits, and retries without another join', async () => {
  override = (q) => q.table === 'items' && q.filters.household_id === 'B' ? result(null, { message: 'offline' }) : undefined;
  expect(await store.getState().joinHousehold('ABCDEF12')).toContain("Couldn't load");
  expect(active).toBe('B');
  expect(store.getState().loadStatus).toBe('error');
  store.getState().addItem({ name: 'blocked', category: 'produce', expiryDate: '2026-11-01', quantity: '1' });
  expect(store.getState().items).toEqual([]);
  override = () => undefined;
  expect(await store.getState().syncFromServer()).toBe(true);
  expect(store.getState().items[0].id).toBe('B-alice');
});

test('failed joins and selections are errors, never success', async () => {
  rpcError = { message: 'invalid invite code' };
  expect(await store.getState().joinHousehold('BADCODE1')).toContain("doesn't match");
  expect(store.getState().loadStatus).toBe('error');
  rpcError = { message: 'not a household member' };
  expect(await store.getState().selectHousehold('outsider')).toContain('not a household member');
});

test('recipes from previous fridge are cleared and their late response is discarded', async () => {
  const slow = deferred(); recipeResponse = slow.promise;
  store.setState({ aiRecipes: [{ id: 'old-recipe' }] });
  const load = store.getState().loadAiRecipes();
  expect(await store.getState().selectHousehold('B')).toBeNull();
  expect(store.getState().aiRecipes).toEqual([]);
  slow.resolve({ ok: true, recipes: [{ id: 'late-A-recipe' }], cached: false }); await load;
  expect(store.getState().aiRecipes).toEqual([]);
});

test('refresh during local write waits and then reloads canonical inventory', async () => {
  const slow = deferred();
  override = (q) => q.table === 'items' && q.operation === 'insert' ? slow.promise : undefined;
  const write = store.getState().addItems([{ name: 'Saving', category: 'produce', expiryDate: '2026-11-01', quantity: '1' }]);
  await tick();
  expect(store.getState().pendingWrites).toBe(1);
  expect(await store.getState().syncFromServer()).toBe(false);
  expect(store.getState().items.some((i) => i.name === 'Saving')).toBe(true);
  expect(await store.getState().selectHousehold('B')).toContain('finish saving');
  slow.resolve(result([row('saved')])); await write; await tick();
  expect(store.getState().pendingWrites).toBe(0);
  expect(store.getState().items[0].id).toBe('A-alice');
});

test('refresh that began before a completed write cannot restore its stale snapshot', async () => {
  const slow = deferred(); let first = true;
  override = (q) => {
    if (q.table === 'items' && q.operation === 'select' && q.columns === '*' && first) { first = false; return slow.promise; }
  };
  const load = store.getState().syncFromServer(); await tick();
  await store.getState().addItems([{ name: 'Saved', category: 'produce', expiryDate: '2026-11-01', quantity: '1' }]);
  slow.resolve(result([row('stale-snapshot')])); await load;
  expect(store.getState().items[0].id).toBe('A-alice');
  expect(store.getState().syncError).toBeNull();
});

test('overlapping foreground, manual, and subscribe loads share one successful result', async () => {
  const slow = deferred(); let reads = 0;
  override = (q) => { if (q.table === 'items' && q.columns === '*') { reads++; return slow.promise; } };
  const foreground = store.getState().syncFromServer();
  const subscription = store.getState().syncFromServer();
  await tick(); expect(reads).toBe(1);
  slow.resolve(result([row('canonical')]));
  expect(await foreground).toBe(true); expect(await subscription).toBe(true);
});

test('late failed write from previous account cannot show an alert or revert current data', async () => {
  const slow = deferred();
  override = (q) => q.table === 'items' && q.operation === 'update' ? slow.promise : undefined;
  store.getState().updateItem('A-alice', { name: 'Saving edit' }); await tick();
  signIn('bob'); await store.getState().syncFromServer();
  slow.resolve(result(null, { message: 'old account network failure' })); await tick();
  expect(alerts).toEqual([]);
  expect(store.getState().items[0].id).toBe('A-bob');
});

test('an edit only succeeds after an acknowledged write for the active item and fridge', async () => {
  const slow = deferred(); let request;
  override = (q) => { if (q.table === 'items' && q.operation === 'update') { request = q; return slow.promise; } };
  const save = store.getState().updateItem('A-alice', { name: 'Apples', category: 'produce', expiryDate: new Date(2026, 10, 5, 12).toISOString() });
  await tick();
  expect(store.getState().pendingWrites).toBe(1);
  expect(request.payload).toEqual({ name: 'Apples', category: 'produce', best_by: '2026-11-05' });
  expect(request.filters).toEqual({ id: 'A-alice', household_id: 'A', status: 'active' });
  slow.resolve(result({ id: 'A-alice' }));
  expect(await save).toBe(true);
  expect(store.getState().items[0].name).toBe('Apples');
});

test('zero affected rows, server errors and rejected edits fail and restore the item', async () => {
  const original = store.getState().items[0];
  for (const response of [() => result(null), () => result(null, { message: 'offline' }), () => Promise.reject(new Error('network'))]) {
    // Attach the rejection before it can become an unhandled promise.
    const safeResponse = Promise.resolve(response()); safeResponse.catch(() => {});
    override = (q) => q.table === 'items' && q.operation === 'update' ? safeResponse : undefined;
    expect(await store.getState().updateItem(original.id, { name: 'Unsaved' })).toBe(false);
    expect(store.getState().items[0]).toEqual(original);
  }
});

test('partial use keeps the item active and uses the existing half event', async () => {
  let event;
  override = (q) => { if (q.table === 'item_events') { event = q.payload; return result(null); } };
  expect(await store.getState().markHalfLeft('A-alice')).toBe(true);
  expect(event).toEqual({ item_id: 'A-alice', household_id: 'A', kind: 'half' });
  expect(store.getState().items[0].amountLeft).toBe(.5);
  expect(store.getState().log).toHaveLength(0);
  expect(await store.getState().markHalfLeft('A-alice')).toBe(false);
});

test('remaining quantity writes preserve the item and roll back failures', async () => {
  override = (q) => q.table === 'items' && q.operation === 'update' ? result({ id: 'A-alice' }) : undefined;
  expect(await store.getState().setAmountLeft('A-alice', .25)).toBe(true);
  expect(store.getState().items[0].amountLeft).toBe(.25);
  expect(await store.getState().setAmountLeft('A-alice', 0)).toBe(false);
  expect(await store.getState().setAmountLeft('A-alice', NaN)).toBe(false);
  override = (q) => q.table === 'items' && q.operation === 'update' ? result(null) : undefined;
  expect(await store.getState().setAmountLeft('A-alice', .75)).toBe(false);
  expect(store.getState().items[0].amountLeft).toBe(.25);
});

test('failed whole use or half-use requests cannot silently discard the item', async () => {
  override = (q) => q.table === 'item_events' ? Promise.reject(new Error('network')) : undefined;
  expect(await store.getState().markHalfLeft('A-alice')).toBe(false);
  expect(store.getState().items[0].amountLeft).toBe(1);
  expect(await store.getState().resolveItem('A-alice', 'used')).toBe(false);
  expect(store.getState().items[0].id).toBe('A-alice');
  expect(store.getState().log).toHaveLength(0);
});

test('toss resolves only its selected item and preserves the server zero-XP rule', async () => {
  store.setState({ items: [...store.getState().items, { ...store.getState().items[0], id: 'keep-me' }] });
  override = (q) => q.table === 'item_events' ? result({ id: 'toss-event', user_id: 'alice', kind: 'tossed', xp: 0, created_at: new Date().toISOString() }) : undefined;
  expect(await store.getState().resolveItem('A-alice', 'tossed', 'forgot')).toBe(true);
  expect(store.getState().items.map(i => i.id)).toEqual(['keep-me']);
  expect(store.getState().log[0].xp).toBe(0);
  expect(store.getState().log[0].outcome).toBe('tossed');
});
