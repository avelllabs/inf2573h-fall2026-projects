import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { ENDPOINT, validateConfig, decryptConfig, loadConfig } from '../config.mjs';
import { mountControl } from '../app.mjs';

const config = { version: 1, endpoint: ENDPOINT, control_id: '10000000-0000-4000-8000-000000000001', secret: Buffer.alloc(32, 7).toString('base64url'), expires_at: '2099-01-01T00:00:00Z' };

test('configuration accepts only the fixed HTTPS endpoint, canonical key, owner identity and expiry', () => {
  assert.equal(validateConfig(config).endpoint, ENDPOINT);
  for (const patch of [{ endpoint: 'http://evil.invalid/' }, { endpoint: `${ENDPOINT}?redirect=elsewhere` }, { secret: 'x' }, { control_id: 'elsewhere' }, { expires_at: 'forever' }, { extra: 'field' }]) {
    assert.throws(() => validateConfig({ ...config, ...patch }), { code: 'INVALID_CONFIG' });
  }
});

test('DPAPI decryption passes only a path in environment and fixed script on stdin; errors never expose stderr', async () => {
  const path = 'C:\\Private configuration\\control.bin'; let invocation;
  const spawnProcess = (command, args, options) => {
    invocation = { command, args, options };
    const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough();
    child.kill = () => {}; let script = '';
    child.stdin.on('data', chunk => { script += chunk; });
    child.stdin.on('finish', () => {
      assert.ok(script.includes('ProtectedData]::Unprotect')); assert.ok(script.includes('DataProtectionScope]::CurrentUser'));
      assert.ok(!script.includes(path)); child.stdout.write(JSON.stringify(config)); child.emit('close', 0);
    });
    return child;
  };
  assert.equal(JSON.parse(await decryptConfig(path, { spawnProcess })).secret, config.secret);
  assert.equal(invocation.options.env.FORME_DEMO_CONFIG_PATH, path);
  assert.ok(!JSON.stringify(invocation.args).includes(config.secret)); assert.equal(invocation.options.windowsHide, true);
  await assert.rejects(loadConfig(path, { read: async () => Buffer.from('cipher'), decrypt: async () => { throw Error(config.secret); } }), error => error.code === 'CONFIG_UNAVAILABLE' && !error.message.includes(config.secret));
});

function fakeDocument() {
  const values = new Map();
  return { getElementById(id) {
    if (!values.has(id)) values.set(id, { textContent: '', disabled: true, hidden: false, addEventListener() {} });
    return values.get(id);
  } };
}
const readyState = { status: 'ready', busy: false, expired: false, expiresAt: config.expires_at, cooldownSeconds: 0, sendCount: 0, notice: '', canSend: true, canCheck: false };

test('UI only fetches initial local state; rapid clicks share one in-flight send, and its clock never polls', async () => {
  const document = fakeDocument(); const calls = []; let resolveSend; let tick;
  const app = mountControl(document, async (url, options) => {
    calls.push({ url, options });
    if (url === '/api/state') return new Response(JSON.stringify({ csrf: 'csrf', state: readyState }));
    return new Promise(resolve => { resolveSend = resolve; });
  }, () => 1000, callback => { tick = callback; });
  await app.ready; assert.equal(calls.length, 1); tick(); tick(); assert.equal(calls.length, 1);
  const first = app.action('send'); const second = app.action('send');
  assert.equal(calls.length, 2); assert.equal(document.getElementById('send').disabled, true);
  resolveSend(new Response(JSON.stringify({ state: { ...readyState, status: 'accepted', canSend: false, canCheck: true, cooldownSeconds: 60, sendCount: 1 } })));
  await Promise.all([first, second]); assert.equal(calls.length, 2);
  assert.equal(document.getElementById('status-title').textContent, 'Accepted by the push service');
  assert.equal(document.getElementById('send-label').textContent, 'Ready in 60s');
});

test('UI never resends after lost local response; reconnect reads state and remains explicit', async () => {
  const document = fakeDocument(); const calls = [];
  const app = mountControl(document, async (url, options) => {
    calls.push({ url, options });
    if (url === '/api/action') throw Error('offline');
    return new Response(JSON.stringify({ csrf: 'csrf', state: calls.length === 1 ? readyState : { ...readyState, status: 'unknown', canSend: false, canCheck: true, sendCount: 1 } }));
  }, Date.now, () => {});
  await app.ready; await app.action('send');
  assert.equal(document.getElementById('send').disabled, true);
  assert.equal(document.getElementById('check').textContent, 'Reconnect to control');
  await app.action('status');
  assert.deepEqual(calls.map(call => call.url), ['/api/state', '/api/action', '/api/state']);
  assert.equal(document.getElementById('status-title').textContent, 'Delivery is not confirmed');
});
