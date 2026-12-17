import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(path, dependencies = {}, globals = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, URL, URLSearchParams, ...globals,
    require: name => { assert(name in dependencies, `Unexpected dependency: ${name}`); return dependencies[name]; },
  });
  return module.exports;
}
const links = evaluate('../src/lib/auth-links.ts', { 'react-native-url-polyfill/auto': {} });
const intent = evaluate('../src/app/+native-intent.tsx', { '../lib/auth-links': links });

test('cold and warm native email callbacks retain only a static notice, including Supabase trailing slash', () => {
  for (const initial of [false, true]) for (const slash of ['', '/']) {
    const path = `vibe5://sign-in${slash}#access_token=SYNTHETIC_ACCESS&refresh_token=SYNTHETIC_REFRESH&type=signup&next=https://evil.invalid`;
    assert.equal(intent.redirectSystemPath({ path, initial }), '/sign-in?confirmation=returned');
    assert.equal(intent.redirectSystemPath({ path: `vibe5://sign-in${slash}?error=access_denied#error_code=otp_expired&error_description=SYNTHETIC_PRIVATE`, initial }), '/sign-in?confirmation=expired');
  }
  assert.equal(links.nativeAuthReturnPath('vibe5://sign-in'), '/sign-in?confirmation=returned');
  assert.equal(intent.redirectSystemPath({ path: '/train?date=2026-10-22', initial: true }), '/train?date=2026-10-22');
  assert.equal(intent.redirectSystemPath({ path: '/sign-in', initial: true }), '/sign-in');
});

test('foreign, malformed, duplicate, nested and oversized auth links never carry credentials or claim verified identity', () => {
  for (const base of ['https://evil.invalid/sign-in', 'vibe5://sign-in.evil.invalid', 'vibe5://user@sign-in', 'vibe5://sign-in:123', 'vibe5://sign-in/extra', 'vibe5:///sign-in', '/sign-in/../today']) {
    assert.equal(links.nativeAuthReturnPath(`${base}?access_token=SYNTHETIC&refresh_token=SYNTHETIC`), '/sign-in?confirmation=error');
  }
  for (const suffix of ['?confirmation=verified', '?confirmation=returned&confirmation=expired', '#error_description=<b>SYNTHETIC</b>', '?error_code=otp_expired#error_code=unknown']) {
    assert.equal(links.nativeAuthReturnPath(`vibe5://sign-in${suffix}`), '/sign-in?confirmation=error');
  }
  assert.equal(links.nativeAuthReturnPath('vibe5://sign-in?next=https%3A%2F%2Fevil.invalid%2F%3Faccess_token%3DSYNTHETIC'), '/sign-in?confirmation=returned');
  assert.equal(links.nativeAuthReturnPath(`vibe5://sign-in#${'a'.repeat(16385)}`), '/sign-in?confirmation=error');
  assert.equal(links.nativeAuthReturnPath('vibe5://sign-in\n#access_token=SYNTHETIC'), '/sign-in?confirmation=error');
  for (const value of [null, undefined, ['returned'], 'verified', '<script>']) assert.equal(links.authReturnNotice(value), null);
});

function browser(href) {
  const listeners = new Map(), replacements = [];
  const win = { location: new URL(href), history: { state: { id: 'synthetic-history' }, replaceState(state, title, path) { replacements.push(path); win.location = new URL(path, win.location); } },
    addEventListener(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); },
    removeEventListener(name, fn) { listeners.get(name)?.delete(fn); },
  };
  return { win, replacements, listeners, emit(name, href) { win.location = new URL(href); for (const fn of listeners.get(name) ?? []) fn(); } };
}

test('web callback cleanup removes query and hash secrets on load and warm events without changing history identity', () => {
  const web = browser('http://localhost:8082/sign-in/?access_token=SYNTHETIC#refresh_token=SYNTHETIC');
  const api = evaluate('../src/lib/auth-links.ts', { 'react-native-url-polyfill/auto': {} }, { window: web.win });
  let changes = 0;
  assert.equal(api.readWebAuthNotice(), 'returned');
  const cleanup = api.watchWebAuthReturns(() => changes++);
  assert.equal(web.win.location.href, 'http://localhost:8082/sign-in?confirmation=returned');
  assert.equal(web.win.history.state.id, 'synthetic-history');
  web.emit('hashchange', 'http://localhost:8082/sign-in#error_code=otp_expired&error_description=SYNTHETIC');
  assert.equal(api.readWebAuthNotice(), 'expired');
  assert.equal(web.win.location.href, 'http://localhost:8082/sign-in?confirmation=expired');
  web.emit('popstate', 'http://localhost:8082/today?code=SYNTHETIC#access_token=SYNTHETIC');
  assert.equal(web.win.location.href, 'http://localhost:8082/today');
  assert.equal(api.readWebAuthNotice(), null); assert.equal(changes, 2);
  assert(web.replacements.every(path => !path.includes('SYNTHETIC')));
  cleanup(); assert.equal([...web.listeners.values()].reduce((n, set) => n + set.size, 0), 0);
});

test('browser-less native globals and unavailable history remain safe and do not authenticate', () => {
  for (const window of [undefined, {}, { location: { href: 'http://localhost/sign-in#access_token=SYNTHETIC' } }]) {
    const api = evaluate('../src/lib/auth-links.ts', { 'react-native-url-polyfill/auto': {} }, { window });
    assert.doesNotThrow(() => api.cleanWebAuthReturn()); assert.doesNotThrow(() => api.watchWebAuthReturns()());
  }
  assert.equal(links.webAuthReturnPath('http://localhost//evil.invalid?code=SYNTHETIC'), '/');
});

test('Supabase initializes with URL session detection off on every platform and cleans web before client creation', () => {
  for (const OS of ['ios', 'android', 'web']) {
    const events = [], expectedSession = { user: { id: 'synthetic-existing-owner' } };
    let options;
    const api = evaluate('../src/lib/supabase.ts', {
      'react-native-url-polyfill/auto': {}, 'react-native': { Platform: { OS }, AppState: {} }, 'expo-secure-store': {},
      './auth-links': { cleanWebAuthReturn: () => events.push('clean') },
      './account-auth-storage': evaluate('../src/lib/account-auth-storage.ts'),
      '@supabase/supabase-js': { processLock() {}, createClient(url, key, config) { events.push('client'); options = config; return { session: expectedSession }; } },
    }, { process: { env: { EXPO_PUBLIC_SUPABASE_URL: 'https://synthetic.supabase.co', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'SYNTHETIC_PUBLIC' } } });
    assert.equal(options.auth.detectSessionInUrl, false);
    if(OS==='web')assert.match(options.auth.storageKey,/^sb-synthetic-auth-token\.tab\./);
    else assert.equal(options.auth.storageKey, 'sb-synthetic-auth-token');
    assert.equal(typeof options.auth.storage.getItem, 'function');
    assert.equal(api.supabase.session, expectedSession);
    assert.deepEqual(events, OS === 'web' ? ['clean', 'client'] : ['client']);
  }
});

const element = (type, props, ...children) => ({ type, props: { ...props, children } });
const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
const flush = () => new Promise(resolve => setImmediate(resolve));

function authHarness(confirmation = null) {
  const cells = [], effects = [], timers = new Map(), requests = [];
  let cursor = 0, dirty = false, now = 1000, timerId = 0;
  const same = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const react = { __esModule: true, default: { createElement: element },
    useState(initial) { const index = cursor++; if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial; return [cells[index], next => { const value = typeof next === 'function' ? next(cells[index]) : next; if (!Object.is(value, cells[index])) { cells[index] = value; dirty = true; } }]; },
    useRef(initial) { const index = cursor++; if (!(index in cells)) cells[index] = { current: initial }; return cells[index]; },
    useEffect(callback, deps) { const index = cursor++, previous = cells[index]; if (!previous || !same(previous.deps, deps)) effects.push(() => { previous?.cleanup?.(); cells[index] = { deps, cleanup: callback() }; }); },
  };
  const request = (action, input) => new Promise((resolve, reject) => requests.push({ action, input, resolve, reject }));
  const Auth = evaluate('../src/features/Auth.tsx', {
    react, 'react-native': { Text: 'Text', View: 'View' }, '../lib/i18n': { useI18n: () => ({ t: en => en }) },
    '../lib/auth-links': links, '../lib/supabase': { supabase: { auth: { signUp: input => request('signup', input), signInWithPassword: input => request('signin', input), resend: input => request('resend', input) } } },
    '../components/ui': { Button: 'Button', Field: 'Field', Message: 'Message' }, '../theme': { typography: { display: 'Georgia' }, useThemeStyles: fn => fn({}) },
  }, { Date: { now: () => now }, setInterval: fn => { const id = ++timerId; timers.set(id, fn); return id; }, clearInterval: id => timers.delete(id) }).default;
  const app = {
    requests,
    render() { let tree, count = 0; do { assert(count++ < 10); dirty = false; cursor = 0; tree = Auth({ confirmation }); while (effects.length) effects.shift()(); } while (dirty); return tree; },
    input(label, value) { flatten(app.render()).find(node => node.type === 'Field' && node.props.label === label).props.onChangeText(value); },
    button(title) { const result = flatten(app.render()).find(node => node.type === 'Button' && node.props.title === title); assert(result, `Missing button ${title}`); return result.props; },
    messages() { return flatten(app.render()).filter(node => node.type === 'Message' && node.props.text).map(node => node.props); },
    advance(ms) { now += ms; for (const fn of [...timers.values()]) fn(); app.render(); },
    unmount() { for (const cell of cells) cell?.cleanup?.(); },
    get timerCount() { return timers.size; },
  };
  app.render(); return app;
}

test('signup uses the exact production callback, blocks same-frame duplicate actions, and retains input for confirmation', async () => {
  const app = authHarness(); app.input('Email', ' synthetic@example.invalid '); app.input('Password', 'synthetic password');
  const create = app.button('Create account').onPress, signin = app.button('Sign in').onPress;
  create(); create(); signin(); assert.equal(app.requests.length, 1);
  assert.equal(app.requests[0].action, 'signup'); assert.equal(app.requests[0].input.email, 'synthetic@example.invalid');
  assert.equal(app.requests[0].input.options.emailRedirectTo, 'vibe5://sign-in');
  app.requests[0].resolve({ data: { session: null }, error: null }); await flush();
  assert(app.messages().some(message => /Check your inbox and spam/.test(message.text)));
  assert.equal(app.button('Resend available in 60s').disabled, true);
  assert.equal(app.button('Sign in').disabled, false);
  app.advance(60_000); assert.equal(app.button('Resend confirmation email').disabled, false);
  assert.equal(flatten(app.render()).find(node => node.type === 'Field' && node.props.label === 'Email').props.value, ' synthetic@example.invalid ');
  app.unmount(); assert.equal(app.timerCount, 0);
});

test('unconfirmed-password response offers explicit resend without requiring a password or auto-sending email', async () => {
  const app = authHarness(); app.input('Email', 'synthetic@example.invalid'); app.input('Password', 'synthetic password');
  app.button('Sign in').onPress(); app.requests[0].resolve({ error: { code: 'email_not_confirmed' } }); await flush();
  assert.equal(app.requests.length, 1); assert(app.messages().some(message => /Confirm your email before/.test(message.text)));
  app.input('Password', '');
  const resend = app.button('Resend confirmation email').onPress; resend(); resend();
  assert.equal(app.requests.length, 2); assert.equal(app.requests[1].action, 'resend');
  assert.equal(app.requests[1].input.type, 'signup'); assert.equal(app.requests[1].input.options.emailRedirectTo, 'vibe5://sign-in');
  assert.equal('password' in app.requests[1].input, false);
  app.requests[1].resolve({ error: null }); await flush();
  assert(app.messages().some(message => /If this email has an account/.test(message.text)));
  resend(); assert.equal(app.requests.length, 2, 'stale handler also respects cooldown');
  app.unmount();
});

test('expired and forged returned notices do not authenticate, send email, or claim the account is verified', () => {
  for (const confirmation of ['expired', 'error', 'returned']) {
    const app = authHarness(confirmation); assert.equal(app.requests.length, 0);
    assert.equal(app.button('Resend confirmation email').disabled, false);
    assert(app.messages().every(message => !/email confirmed|email verified|signed in successfully/i.test(message.text)));
    app.button('Resend confirmation email').onPress(); assert.equal(app.requests.length, 0, 'invalid email prevents resend');
    assert(app.messages().some(message => /Enter your email above/.test(message.text))); app.unmount();
  }
});

test('failed requests preserve recovery, show cooldown, and do not surface arbitrary provider text', async () => {
  const app = authHarness(); app.input('Email', 'synthetic@example.invalid'); app.input('Password', 'synthetic password');
  app.button('Create account').onPress(); app.requests[0].reject(new Error('SYNTHETIC_SECRET https://private.invalid')); await flush();
  assert(app.messages().some(message => /Check your connection/.test(message.text)));
  assert(app.messages().every(message => !message.text.includes('SYNTHETIC_SECRET')));
  assert.equal(app.button('Resend available in 60s').disabled, true);
  app.advance(60_000); app.button('Create account').onPress(); assert.equal(app.requests.length, 2);
  app.requests[1].resolve({ error: { code: 'over_email_send_rate_limit' } }); await flush();
  assert(app.messages().some(message => /limited by the service/.test(message.text))); app.unmount();
});

test('unmount clears countdown and ignores late UI results; a link never needs an auth request', async () => {
  const app = authHarness('returned'); app.input('Email', 'synthetic@example.invalid');
  app.button('Resend confirmation email').onPress(); app.render(); app.unmount();
  assert.equal(app.timerCount, 0); app.requests[0].resolve({ error: null }); await flush();
  assert.equal(app.requests.length, 1);
});
