import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from '../server.mjs';
import { ENDPOINT, validateConfig } from '../config.mjs';

const config = validateConfig({ version: 1, endpoint: ENDPOINT, control_id: '10000000-0000-4000-8000-000000000001', secret: Buffer.alloc(32, 7).toString('base64url'), expires_at: '2099-01-01T00:00:00Z' });
async function fixture(run) {
  let calls = 0; let saved;
  const server = await createServer({ config, fingerprint: 'cipher-hash', port: 0, journal: { load: async () => null, save: async record => { saved = { ...record }; } }, fetchImpl: async (_url, options) => {
    calls++; const body = JSON.parse(options.body); return new Response(JSON.stringify({ ...body, status: 'accepted' }));
  } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try { await run({ origin, calls: () => calls, saved: () => saved }); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('only same-origin CSRF-authenticated POST reaches the provider; hostile Host, Origin, payload and unicode token are blocked', async () => {
  await fixture(async ({ origin, calls }) => {
    const { csrf } = await (await fetch(`${origin}/api/state`)).json();
    const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-Forme-CSRF': csrf };
    for (const override of [{ Origin: 'https://evil.invalid' }, { 'X-Forme-CSRF': 'x'.repeat(43) }, { 'X-Forme-CSRF': 'é'.repeat(43) }, { Origin: '' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
      const response = await fetch(`${origin}/api/action`, { method: 'POST', headers: { ...headers, ...override }, body: '{"action":"send"}' });
      assert.equal(response.status, 403);
    }
    const wrongHost = await new Promise((resolve, reject) => {
      const request = http.request(`${origin}/api/action`, { method: 'POST', headers: { ...headers, Host: 'evil.invalid' } }, response => { response.resume(); resolve(response.statusCode); });
      request.on('error', reject); request.end('{"action":"send"}');
    });
    assert.equal(wrongHost, 403);
    const extra = await fetch(`${origin}/api/action`, { method: 'POST', headers, body: '{"action":"send","message":"arbitrary"}' });
    assert.equal(extra.status, 400); assert.equal(calls(), 0);
    const results = await Promise.all([1, 2].map(() => fetch(`${origin}/api/action`, { method: 'POST', headers, body: '{"action":"send"}' })));
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]); assert.equal(calls(), 1);
  });
});

test('browser responses contain no token, target or request UUID and serve a restrictive no-cache policy', async () => {
  await fixture(async ({ origin }) => {
    for (const route of ['/', '/app.css', '/app.mjs', '/api/state', '/health']) {
      const response = await fetch(origin + route); const text = await response.text();
      assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.ok(response.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
      assert.ok(!text.includes(config.secret)); assert.ok(!text.includes(config.control_id)); assert.ok(!text.includes(ENDPOINT));
    }
    assert.equal((await fetch(`${origin}/../server.mjs`)).status, 404);
    assert.equal((await fetch(`${origin}/api/action`)).status, 404);
  });
});
