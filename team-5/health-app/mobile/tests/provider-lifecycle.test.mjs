import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const flush = () => new Promise(resolve => setImmediate(resolve));
const plain = value => JSON.parse(JSON.stringify(value));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function evaluate(relative, dependencies) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}
// Execute the real provider effects with deterministic platform/auth boundaries.
function hooks() {
  const cells = [], effects = [], cleanups = [];
  let cursor = 0, firstRender = true, writes = 0;
  const element = (type, props, ...children) => ({ type, props: { ...props, children } });
  const react = {
    __esModule: true, default: { createElement: element },
    createContext: initial => ({ Provider: 'Provider', initial }),
    useContext: context => context.initial,
    useState(initial) {
      const index = cursor++;
      if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial;
      return [cells[index], next => { writes++; cells[index] = typeof next === 'function' ? next(cells[index]) : next; }];
    },
    useEffect(effect) { if (firstRender) effects.push(effect); },
  };
  return {
    react,
    render(component) { cursor = 0; const result = component({ children: 'synthetic-child' }); firstRender = false; return result; },
    mount() { effects.forEach(effect => cleanups.push(effect())); },
    unmount() { cleanups.forEach(cleanup => cleanup?.()); },
    get writes() { return writes; },
  };
}

function accessibilityHarness(os) {
  const state = hooks(), listeners = new Map(), queries = {}, calls = [];
  const accessibility = {
    addEventListener(event, callback) {
      calls.push(event); listeners.set(event, callback);
      return { remove: () => listeners.delete(event) };
    },
  };
  for (const name of ['isReduceMotionEnabled', 'isReduceTransparencyEnabled', 'isDarkerSystemColorsEnabled']) {
    queries[name] = deferred();
    accessibility[name] = () => { calls.push(name); return queries[name].promise; };
  }
  const { AppleDesignProvider } = evaluate('../src/lib/apple-design.tsx', { react: state.react, 'react-native': { Platform: { OS: os }, AccessibilityInfo: accessibility } });
  const NativeProvider = AppleDesignProvider({ children: 'synthetic-child' }).type;
  const snapshot = () => plain(state.render(NativeProvider).props.value);
  snapshot(); state.mount();
  return { snapshot, state, calls, queries, listeners, emit: (event, value) => listeners.get(event)?.(value) };
}

test('Android motion follows the system query and live changes without calling iOS-only APIs', async () => {
  const app = accessibilityHarness('android');
  assert.equal(app.snapshot().reducedMotion, true, 'Motion stays reduced until the system preference is known');
  app.queries.isReduceMotionEnabled.resolve(false); await flush();
  assert.equal(app.snapshot().reducedMotion, false);
  assert.equal(app.snapshot().isAppleDesign, false);
  assert.deepEqual(app.calls.sort(), ['isReduceMotionEnabled', 'reduceMotionChanged']);
  app.emit('reduceMotionChanged', true); assert.equal(app.snapshot().reducedMotion, true);
  app.emit('reduceMotionChanged', false); assert.equal(app.snapshot().reducedMotion, false);
  app.state.unmount(); assert.equal(app.listeners.size, 0);
});

test('a newer native accessibility event wins over a delayed initial query on both platforms', async () => {
  for (const os of ['ios', 'android']) {
    const app = accessibilityHarness(os);
    app.emit('reduceMotionChanged', true);
    app.queries.isReduceMotionEnabled.resolve(false); await flush();
    assert.equal(app.snapshot().reducedMotion, true, os);
    app.state.unmount();
  }
});

test('iOS transparency and contrast continue to follow queries and preference changes', async () => {
  const app = accessibilityHarness('ios');
  app.queries.isReduceMotionEnabled.resolve(false);
  app.queries.isReduceTransparencyEnabled.resolve(false);
  app.queries.isDarkerSystemColorsEnabled.resolve(true); await flush();
  assert.deepEqual(app.snapshot(), { reducedTransparency: false, reducedMotion: false, highContrast: true, isAppleDesign: true });
  app.emit('reduceTransparencyChanged', true); app.emit('darkerSystemColorsChanged', false);
  assert.equal(app.snapshot().reducedTransparency, true); assert.equal(app.snapshot().highContrast, false);
  app.state.unmount(); assert.equal(app.listeners.size, 0);
});

test('unavailable native preferences keep conservative defaults and can recover through events', async () => {
  const app = accessibilityHarness('android');
  app.queries.isReduceMotionEnabled.reject(Error('Synthetic native module unavailable')); await flush();
  assert.equal(app.snapshot().reducedMotion, true);
  app.emit('reduceMotionChanged', false); assert.equal(app.snapshot().reducedMotion, false);
  app.state.unmount();
});

test('unmounted accessibility providers ignore outstanding queries and queued events', async () => {
  for (const os of ['ios', 'android']) {
    const app = accessibilityHarness(os), pendingEvent = app.listeners.get('reduceMotionChanged');
    app.state.unmount(); const before = app.state.writes;
    app.queries.isReduceMotionEnabled.resolve(false); pendingEvent?.(false); await flush();
    assert.equal(app.state.writes, before, os); assert.equal(app.listeners.size, 0);
  }
});

function sessionHarness(configured = true) {
  const state = hooks(), initial = deferred();
  const retired=new Set();let retirementListener,clientListener;
  let listener, unsubscribed = 0, stopped = 0, watching = 0;
  const makeClient = pending => ({ auth: {
    onAuthStateChange(callback) { listener = callback; return { data: { subscription: { unsubscribe() { unsubscribed++; } } } }; },
    getSession: () => pending.promise,
  } });
  const supabase = configured ? makeClient(initial) : null;
  const boundary={supabase,subscribeSupabaseClient:callback=>{clientListener=callback;return()=>{clientListener=undefined;};},watchAppState:()=>{watching++;return()=>{stopped++;};},isAccountSessionRetired:id=>retired.has(id),subscribeAccountSessionRetirement:callback=>{retirementListener=callback;return()=>{retirementListener=undefined;};}};
  const { SessionProvider } = evaluate('../src/lib/session.tsx', {
    react: state.react,
    './deleted-account-cleanup': { resumeDeletedAccountCleanup: async () => {} },
    './supabase': boundary,
    '../components/ui': { errorText: error => error.message },
  });
  const snapshot = () => plain(state.render(SessionProvider).props.value);
  snapshot(); state.mount();
  return { state, initial, snapshot, emit: (event, value) => listener?.(event, value),retire:id=>{retired.add(id);retirementListener?.(id);},rotate:pending=>{const old=listener;boundary.supabase=makeClient(pending);clientListener?.();return old;}, cleanupCounts: () => ({ unsubscribed, stopped, watching }) };
}
const session = id => ({ user: { id }, access_token: `synthetic-${id}` });

test('initial session lookup still hydrates a session when no auth event has arrived', async () => {
  const app = sessionHarness(); assert.equal(app.snapshot().ready, false);
  app.initial.resolve({ data: { session: session('initial') }, error: null }); await flush();
  assert.deepEqual(app.snapshot(), { session: session('initial'), ready: true, error: '' }); app.state.unmount();
});

test('deletion retires only its owner and late auth events cannot replace a newly signed-in account',async()=>{
 const app=sessionHarness();app.emit('SIGNED_IN',session('old'));app.retire('old');
 assert.equal(app.snapshot().session,null);
 app.emit('SIGNED_IN',session('new'));app.retire('old');app.emit('TOKEN_REFRESHED',session('old'));app.emit('SIGNED_IN',session('old'));
 assert.deepEqual(app.snapshot().session,session('new'));
 app.initial.resolve({data:{session:session('old')},error:null});await flush();assert.deepEqual(app.snapshot().session,session('new'));
 app.state.unmount();const before=app.state.writes;app.retire('new');assert.equal(app.state.writes,before);
});

test('deleted session cannot return through initial hydration before the first auth event',async()=>{
 const app=sessionHarness();app.retire('old');app.initial.resolve({data:{session:session('old')},error:null});await flush();
 assert.equal(app.snapshot().session,null);assert.equal(app.snapshot().ready,true);app.state.unmount();
});

test('client replacement reconnects the provider and ignores every callback from the disposed client',async()=>{
 const app=sessionHarness(),next=deferred();app.emit('SIGNED_IN',session('new'));
 const previous=app.rotate(next);
 previous('SIGNED_OUT',null);previous('SIGNED_IN',session('old'));
 app.initial.resolve({data:{session:session('old')},error:null});await flush();assert.deepEqual(app.snapshot().session,session('new'));
 next.resolve({data:{session:session('new')},error:null});await flush();assert.deepEqual(app.snapshot().session,session('new'));
 app.emit('SIGNED_OUT',null);assert.equal(app.snapshot().session,null);
 assert.deepEqual(app.cleanupCounts(),{unsubscribed:1,stopped:1,watching:2});app.state.unmount();
 assert.deepEqual(app.cleanupCounts(),{unsubscribed:2,stopped:2,watching:2});
});

test('late initial session lookup cannot resurrect a signed-out session or erase a fresh sign-in', async () => {
  for (const [event, latest, stale] of [['SIGNED_OUT', null, session('old')], ['SIGNED_IN', session('new'), null], ['TOKEN_REFRESHED', session('refreshed'), session('old')]]) {
    const app = sessionHarness();
    app.emit('INITIAL_SESSION', session('old'));
    app.emit(event, latest);
    app.initial.resolve({ data: { session: stale }, error: null }); await flush();
    assert.deepEqual(app.snapshot(), { session: latest, ready: true, error: '' }, event); app.state.unmount();
  }
});

test('a delayed INITIAL_SESSION event cannot overwrite a newer live auth event', async () => {
  const app = sessionHarness(); app.emit('SIGNED_IN', session('new'));
  app.emit('INITIAL_SESSION', null);
  assert.deepEqual(app.snapshot(), { session: session('new'), ready: true, error: '' }); app.state.unmount();
});

test('a failed initial lookup cannot show an obsolete error after a newer auth event', async () => {
  for (const rejected of [true, false]) {
    const app = sessionHarness(); app.emit('SIGNED_IN', session('new'));
    if (rejected) app.initial.reject(Error('Synthetic stale storage error'));
    else app.initial.resolve({ data: { session: null }, error: { message: 'Synthetic stale auth error' } });
    await flush(); assert.deepEqual(app.snapshot(), { session: session('new'), ready: true, error: '' }); app.state.unmount();
  }
});

test('initial lookup failures remain visible without a newer live event, and sign-in clears the error', async () => {
  for (const rejected of [true, false]) {
    const app = sessionHarness(); app.emit('INITIAL_SESSION', null);
    if (rejected) app.initial.reject(Error('Synthetic storage unavailable'));
    else app.initial.resolve({ data: { session: null }, error: { message: 'Synthetic storage unavailable' } });
    await flush(); assert.deepEqual(app.snapshot(), { session: null, ready: true, error: 'Synthetic storage unavailable' });
    app.emit('SIGNED_IN', session('new')); assert.equal(app.snapshot().error, ''); app.state.unmount();
  }
});

test('session cleanup unsubscribes and stops refresh while ignoring late promises and events', async () => {
  const app = sessionHarness(); app.state.unmount(); const before = app.state.writes;
  app.emit('SIGNED_IN', session('late')); app.initial.resolve({ data: { session: session('late') }, error: null }); await flush();
  assert.equal(app.state.writes, before); assert.deepEqual(app.cleanupCounts(), { unsubscribed: 1, stopped: 1, watching: 1 });
});

test('an unconfigured session provider is immediately ready without starting auth work', () => {
  const app = sessionHarness(false);
  assert.deepEqual(app.snapshot(), { session: null, ready: true, error: '' });
  assert.deepEqual(app.cleanupCounts(), { unsubscribed: 0, stopped: 0, watching: 0 }); app.state.unmount();
});
