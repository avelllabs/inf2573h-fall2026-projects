import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createControl, fileJournal } from '../control.mjs';
import { ENDPOINT, validateConfig } from '../config.mjs';

export const config = validateConfig({ version: 1, endpoint: ENDPOINT, control_id: '10000000-0000-4000-8000-000000000001', secret: Buffer.alloc(32, 7).toString('base64url'), expires_at: '2099-01-01T00:00:00Z' });
const requestId = '20000000-0000-4000-8000-000000000002';
const receipt = (status, id = requestId) => new Response(JSON.stringify({ control_id: config.control_id, request_id: id, status }));
export const memoryJournal = () => { let record = null; return { load: async () => record && { ...record }, save: async data => { record = { ...data }; } }; };

test('concurrent send clicks dispatch once; status uses the original request and provider handoff stays distinct', async () => {
  let calls = []; let time = 100000;
  const control = await createControl({ config, journal: memoryJournal(), now: () => time, uuid: () => requestId, fetchImpl: async (url, options) => {
    calls.push({ url, options }); return receipt(calls.length === 1 ? 'accepted' : 'provider_delivered');
  } });
  const result = await Promise.allSettled([control.execute('send'), control.execute('send')]);
  assert.equal(result[0].status, 'fulfilled'); assert.equal(result[1].reason.code, 'BUSY');
  assert.equal(calls.length, 1); assert.equal(control.state().sendCount, 1);
  assert.equal(calls[0].url, ENDPOINT); assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.headers.Authorization, `Bearer ${config.secret}`);
  const state = await control.execute('status');
  assert.equal(state.status, 'provider_delivered');
  assert.deepEqual(JSON.parse(calls[1].options.body), { control_id: config.control_id, request_id: requestId, action: 'status' });
  time += 60000; assert.equal(control.state().canSend, true);
});

test('lost response, restart, and 404 status keep the frozen ID without resending', async () => {
  const journal = memoryJournal(); let sends = 0;
  let control = await createControl({ config, journal, uuid: () => requestId, fetchImpl: async () => { sends++; throw Error(`secret ${config.secret}`); } });
  assert.equal((await control.execute('send')).status, 'unknown');
  control = await createControl({ config, journal, now: () => Date.now() + 120000, fetchImpl: async (_url, options) => {
    assert.equal(JSON.parse(options.body).request_id, requestId);
    assert.equal(JSON.parse(options.body).action, 'status'); return new Response('{}', { status: 404 });
  } });
  await assert.rejects(control.execute('send'), { code: 'CHECK_FIRST' });
  assert.equal((await control.execute('status')).status, 'unknown'); assert.equal(sends, 1);
  assert.ok(!JSON.stringify(control.state()).includes(config.secret));
});

test('expiry and failed local write prevent network actions', async () => {
  let calls = 0;
  const expired = await createControl({ config, journal: memoryJournal(), now: () => Date.parse(config.expires_at), fetchImpl: async () => { calls++; } });
  await assert.rejects(expired.execute('send'), { code: 'EXPIRED' }); assert.equal(expired.state().canSend, false);
  const blocked = await createControl({ config, journal: { load: async () => null, save: async () => { throw Error('disk'); } }, fetchImpl: async () => { calls++; } });
  await assert.rejects(blocked.execute('send'), { code: 'LOCAL_STATE_UNAVAILABLE' });
  assert.equal(blocked.state().canSend, false); assert.equal(calls, 0);
});

test('wrong-owner, invalid, oversized and non-success receipts remain unknown and redact error bodies', async () => {
  for (const response of [receipt('accepted', '30000000-0000-4000-8000-000000000003'), receipt('displayed'), new Response('s'.repeat(9000)), new Response(config.secret, { status: 401 })]) {
    const control = await createControl({ config, journal: memoryJournal(), uuid: () => requestId, fetchImpl: async () => response });
    const state = await control.execute('send'); assert.equal(state.status, 'unknown');
    assert.ok(!JSON.stringify(state).includes(config.secret)); assert.equal(state.canSend, false);
  }
});

test('on-disk intent is written before dispatch and resumes interrupted sending as unknown', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'forme-control-'));
  try {
    const filename = path.join(directory, 'control.bin.state.json');
    const journal = fileJournal(filename, config.control_id);
    const control = await createControl({ config, journal, uuid: () => requestId, fetchImpl: async () => {
      const saved = JSON.parse(await readFile(filename, 'utf8')); assert.equal(saved.status, 'sending');
      assert.equal(saved.request_id, requestId); assert.ok(!JSON.stringify(saved).includes(config.secret));
      return receipt('pending');
    } });
    assert.equal((await control.execute('send')).status, 'pending');
    await journal.save({ request_id: requestId, status: 'sending', send_count: 1, last_send_at: 1 });
    const resumed = await createControl({ config, journal }); assert.equal(resumed.state().status, 'unknown');
  } finally {
    assert.ok(path.resolve(directory).startsWith(path.resolve(os.tmpdir()) + path.sep + 'forme-control-'));
    await rm(directory, { recursive: true });
  }
});
