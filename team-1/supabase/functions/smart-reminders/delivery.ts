import { reminderRecipe, type Ingredient } from './recipe.ts';

export type Rpc = (name: string, args?: Record<string, unknown>) => Promise<unknown>;
type Request = (url: string, init: RequestInit) => Promise<Response>;
type Payload = { expo_push_token: string; session_id: string; item_id: string; household_id: string; name: string; best_by: string; ttl: number };
type Receipt = { id: string; ticket_id: string; session_id: string | null; expo_push_token: string | null };
type Result = { status: string; id?: string; details?: { error?: string } };

const API = 'https://exp.host/--/api/v2/push/';

export async function deliverSmartReminders(rpc: Rpc, request: Request = fetch, accessToken?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const post = (path: string, body: unknown) => request(API + path, {
    method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
  });
  const finish = (id: string, outcome: string, ticket?: string, token?: string, sourceTicket?: string) => rpc('finish_smart_reminder', {
    delivery_id: id, outcome, ticket: ticket ?? null, token: token ?? null, source_ticket: sourceTicket ?? null,
  });
  const retire = (row: { session_id: string | null; expo_push_token: string | null }) => rpc('retire_smart_reminder_device', {
    device_session_id: row.session_id, token: row.expo_push_token,
  });
  const rejection = async (id: string, result: Result, device: { session_id: string | null; expo_push_token: string | null }, sourceTicket?: string) => {
    const reason = result.details?.error;
    if (reason === 'DeviceNotRegistered') await retire(device);
    await finish(id, reason === 'MessageRateExceeded' ? 'retry' : 'error', undefined, undefined, sourceTicket);
  };

  // Receipt queries can be retried safely; they never send another notification.
  const receipts = await rpc('smart_reminder_receipts') as Receipt[];
  if (receipts.length) {
    let response: Response | undefined;
    try { response = await post('getReceipts', { ids: receipts.map((r) => r.ticket_id) }); } catch { /* retry next run */ }
    if (response?.ok) {
      const body = await response.json().catch(() => null);
      for (const row of receipts) {
        const result = body?.data?.[row.ticket_id] as Result | undefined;
        if (result?.status === 'ok') await finish(row.id, 'provider_delivered', undefined, undefined, row.ticket_id);
        else if (result?.status === 'error') await rejection(row.id, result, row, row.ticket_id);
      }
    }
  }

  const claimed = await rpc('claim_smart_reminders') as string[];
  const send = async (id: string) => {
    // Re-read current state after claiming, immediately before contacting Expo.
    const payload = await rpc('smart_reminder_recipe_payload', { delivery_id: id }) as { item: Payload; ingredients: Ingredient[] } | null;
    if (!payload) { await finish(id, 'cancelled'); return; }
    const { item, ingredients } = payload;
    const recipe = reminderRecipe(item.item_id, ingredients);
    let response: Response;
    try {
      response = await post('send', [{
        to: item.expo_push_token, title: recipe?.title ?? `Use your ${item.name} soon`,
        body: recipe?.body ?? `Recorded expiry: ${item.best_by}. Open your fridge to check it.`,
        ttl: item.ttl, channelId: 'smart-reminders',
        data: {
          kind: 'smart-reminder', itemId: item.item_id, householdId: item.household_id, expiryDate: item.best_by,
          url: recipe ? `/quest/${recipe.recipeId}` : `/item/${item.item_id}`,
          ...(recipe ? { recipeId: recipe.recipeId, ingredientIds: recipe.ingredientIds } : {}),
        },
      }]);
    } catch {
      // A timeout may have happened after acceptance. Retrying could duplicate it.
      await finish(id, 'unknown'); return;
    }
    if (!response.ok) {
      await finish(id, response.status === 429 || response.status >= 500 ? 'retry' : 'error'); return;
    }
    const body = await response.json().catch(() => null);
    const result = body?.data?.[0] as Result | undefined;
    if (result?.status === 'ok' && result.id) await finish(id, 'accepted', result.id, item.expo_push_token);
    else if (result?.status === 'error') await rejection(id, result, item);
    else await finish(id, 'unknown');
  };
  // Bound outbound concurrency and keep a slow request within the Edge runtime budget.
  for (let i = 0; i < claimed.length; i += 5) await Promise.all(claimed.slice(i, i + 5).map(send));
  return { processed: claimed.length, receiptsChecked: receipts.length };
}
