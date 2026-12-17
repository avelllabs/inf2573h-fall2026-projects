import { expect, test } from 'bun:test';
import { subscribeToHousehold } from '../src/lib/householdRealtime.ts';
const wait = (ms = 220) => new Promise((r) => setTimeout(r, ms));
function fakeClient() {
  const handlers = {};
  const channel = { on(_event, filter, callback) { handlers.filter = filter; handlers.event = callback; return this; }, subscribe(callback) { handlers.status = callback; return this; } };
  return { handlers, channel: () => channel, removeChannel: () => { handlers.removed = true; } };
}

test('coalesces event bursts, fetches on reconnect, and removes old channel', async () => {
  const client = fakeClient(); let calls = 0;
  const stop = subscribeToHousehold(client, 'B', async () => { calls++; }, () => {});
  expect(client.handlers.filter).toEqual({ event: '*', schema: 'public', table: 'household_inventory_versions', filter: 'household_id=eq.B' });
  for (let i = 0; i < 10; i++) client.handlers.event();
  await wait(); expect(calls).toBe(1);
  client.handlers.status('SUBSCRIBED'); await wait(); expect(calls).toBe(2);
  client.handlers.status('CHANNEL_ERROR'); client.handlers.status('SUBSCRIBED'); await wait(); expect(calls).toBe(3);
  client.handlers.event(); stop(); await wait();
  client.handlers.event(); client.handlers.status('SUBSCRIBED'); await wait();
  expect(calls).toBe(3); expect(client.handlers.removed).toBe(true);
});

test('events during an in-flight canonical fetch cause one follow-up fetch', async () => {
  const client = fakeClient(); let calls = 0; let release;
  const slow = new Promise((r) => { release = r; });
  const stop = subscribeToHousehold(client, 'A', async () => { if (++calls === 1) await slow; }, () => {});
  client.handlers.event(); await wait(); expect(calls).toBe(1);
  client.handlers.event(); client.handlers.event(); release(); await wait();
  expect(calls).toBe(2); stop();
});
