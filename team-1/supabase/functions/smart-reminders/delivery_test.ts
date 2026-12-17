import { deliverSmartReminders, type Rpc } from './delivery.ts';

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
const item = { name: 'Spinach', best_by: '2030-06-03', item_id: 'item-1', household_id: 'house-1', session_id: 'session-1', expo_push_token: 'ExpoPushToken[test]', ttl: 3600 };
function fixture(options: { payload?: unknown; receipts?: unknown[]; claimed?: string[] } = {}) {
  const calls: { name: string; args?: Record<string, unknown> }[] = [];
  const rpc: Rpc = async (name, args) => {
    calls.push({ name, args });
    if (name === 'claim_smart_reminders') return options.claimed ?? ['delivery-1'];
    if (name === 'smart_reminder_recipe_payload') return options.payload === undefined ? { item, ingredients: [] } : options.payload;
    if (name === 'smart_reminder_receipts') return options.receipts ?? [];
    return null;
  };
  return { rpc, calls, outcomes: () => calls.filter((c) => c.name === 'finish_smart_reminder').map((c) => c.args?.outcome) };
}
const response = (data: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(data), { status }));

Deno.test('sends a named item and records acceptance, not delivery', async () => {
  const f = fixture();
  const requests: unknown[] = [];
  await deliverSmartReminders(f.rpc, (_url, init) => {
    requests.push(JSON.parse(init.body as string));
    return response({ data: [{ status: 'ok', id: 'ticket-1' }] });
  });
  equal((requests[0] as Record<string, unknown>[])[0], {
    to: item.expo_push_token, title: 'Use your Spinach soon', body: 'Recorded expiry: 2030-06-03. Open your fridge to check it.',
    ttl: 3600, channelId: 'smart-reminders',
    data: { kind: 'smart-reminder', itemId: 'item-1', householdId: 'house-1', expiryDate: '2030-06-03', url: '/item/item-1' },
  });
  equal(f.outcomes(), ['accepted']);
  equal(f.calls.at(-1)?.args?.token, item.expo_push_token);
});

Deno.test('rechecked resolved item, disabled preference or lost membership cancels without a request', async () => {
  const f = fixture({ payload: null });
  await deliverSmartReminders(f.rpc, () => { throw new Error('must not send'); });
  equal(f.outcomes(), ['cancelled']);
});

Deno.test('suggests an existing recipe with only its expiring ingredients and a recipe destination', async () => {
  const f = fixture({ payload: { item, ingredients: [
    { id: item.item_id, name: 'Spinach', category: 'produce', best_by: '2030-06-03', expiring: true },
    { id: 'cheese', name: 'Cheddar', category: 'cheese', best_by: '2030-06-10', expiring: false },
    { id: 'milk', name: 'Milk', category: 'milk', best_by: '2030-06-02', expiring: true },
  ] } });
  let notification: Record<string, unknown> = {};
  await deliverSmartReminders(f.rpc, (_url, init) => {
    [notification] = JSON.parse(init.body as string);
    return response({ data: [{ status: 'ok', id: 'ticket-recipe' }] });
  });
  equal(notification.title, 'Make Green Pasta');
  equal(notification.body, 'With Spinach and Milk expiring soon!');
  equal(notification.data, {
    kind: 'smart-reminder', itemId: item.item_id, householdId: item.household_id, expiryDate: item.best_by,
    url: '/quest/green-pasta', recipeId: 'green-pasta', ingredientIds: [item.item_id, 'cheese', 'milk'],
  });
  equal(f.outcomes(), ['accepted']);
});

for (const status of [429, 500, 503]) {
  Deno.test(`HTTP ${status} is retried by the queue`, async () => {
    const f = fixture();
    await deliverSmartReminders(f.rpc, () => response({}, status));
    equal(f.outcomes(), ['retry']);
  });
}
for (const status of [400, 401, 403]) {
  Deno.test(`HTTP ${status} is terminal`, async () => {
    const f = fixture();
    await deliverSmartReminders(f.rpc, () => response({}, status));
    equal(f.outcomes(), ['error']);
  });
}
Deno.test('ambiguous network failure is not blindly retried', async () => {
  const f = fixture();
  await deliverSmartReminders(f.rpc, () => Promise.reject(new Error('timeout after possible acceptance')));
  equal(f.outcomes(), ['unknown']);
});
Deno.test('malformed success response is uncertain', async () => {
  const f = fixture();
  await deliverSmartReminders(f.rpc, () => response({}));
  equal(f.outcomes(), ['unknown']);
});
Deno.test('unregistered device is retired using the token actually sent', async () => {
  const f = fixture();
  await deliverSmartReminders(f.rpc, () => response({ data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] }));
  equal(f.calls.find((c) => c.name === 'retire_smart_reminder_device')?.args, { device_session_id: item.session_id, token: item.expo_push_token });
  equal(f.outcomes(), ['error']);
});
Deno.test('explicit per-device rate rejection is retried', async () => {
  const f = fixture();
  await deliverSmartReminders(f.rpc, () => response({ data: [{ status: 'error', details: { error: 'MessageRateExceeded' } }] }));
  equal(f.outcomes(), ['retry']);
});
Deno.test('receipt success is recorded separately from ticket acceptance', async () => {
  const f = fixture({ claimed: [], receipts: [{ id: 'delivery-1', ticket_id: 'ticket-1' }] });
  await deliverSmartReminders(f.rpc, () => response({ data: { 'ticket-1': { status: 'ok' } } }));
  equal(f.outcomes(), ['provider_delivered']);
});
Deno.test('receipt DeviceNotRegistered cannot retire a rotated token', async () => {
  const f = fixture({ claimed: [], receipts: [{ id: 'delivery-1', ticket_id: 'ticket-1', session_id: 'session-1', expo_push_token: 'ExpoPushToken[old]' }] });
  await deliverSmartReminders(f.rpc, () => response({ data: { 'ticket-1': { status: 'error', details: { error: 'DeviceNotRegistered' } } } }));
  equal(f.calls.find((c) => c.name === 'retire_smart_reminder_device')?.args?.token, 'ExpoPushToken[old]');
});
Deno.test('receipt lookup timeout keeps acceptance and never resends', async () => {
  const f = fixture({ claimed: [], receipts: [{ id: 'delivery-1', ticket_id: 'ticket-1' }] });
  await deliverSmartReminders(f.rpc, () => Promise.reject(new Error('offline')));
  equal(f.outcomes(), []);
});
Deno.test('receipt retry carries its source ticket to reject stale updates', async () => {
  const f = fixture({ claimed: [], receipts: [{ id: 'delivery-1', ticket_id: 'ticket-1' }] });
  await deliverSmartReminders(f.rpc, () => response({ data: { 'ticket-1': { status: 'error', details: { error: 'MessageRateExceeded' } } } }));
  equal(f.outcomes(), ['retry']);
  equal(f.calls.find((c) => c.name === 'finish_smart_reminder')?.args?.source_ticket, 'ticket-1');
});
Deno.test('a job with no qualifying items sends nothing', async () => {
  const f = fixture({ claimed: [] });
  await deliverSmartReminders(f.rpc, () => { throw new Error('must not request'); });
  equal(f.outcomes(), []);
});
Deno.test('outbound concurrency is bounded at five requests', async () => {
  const f = fixture({ claimed: Array.from({ length: 12 }, (_, i) => `delivery-${i}`) });
  let active = 0, peak = 0;
  await deliverSmartReminders(f.rpc, async () => {
    active++; peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 1)); active--;
    return new Response(JSON.stringify({ data: [{ status: 'ok', id: 'ticket' }] }));
  });
  equal(peak, 5);
  equal(f.outcomes().length, 12);
});
