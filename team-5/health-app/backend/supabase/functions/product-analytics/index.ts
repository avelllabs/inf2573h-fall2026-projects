import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { validAnalyticsRequest } from '../../../../shared/product-analytics.ts';
import { readAnalyticsBody } from './transport.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
function publicKey() {
  try { const key = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default; if (typeof key === 'string' && key) return key; } catch { /* Legacy project keys. */ }
  return Deno.env.get('SUPABASE_ANON_KEY') ?? '';
}
/** Metadata stays in Canada. No external capture or privileged credentials in this handler. */
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ accepted: false }, 405);
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(5000)]);
  try {
    const authorization = req.headers.get('Authorization') ?? '';
    if (!/^Bearer\s+\S+$/i.test(authorization)) return json({ accepted: false }, 401);
    const url = Deno.env.get('SUPABASE_URL'), key = publicKey();
    if (!url || !key) return json({ accepted: false }, 503);
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: authorization }, fetch: (url, options) => fetch(url, { ...options, signal }) } });
    const { data, error } = await client.auth.getUser(authorization.replace(/^Bearer\s+/i, ''));
    if (error || !data.user || data.user.is_anonymous) return json({ accepted: false }, 401);
    const input = await readAnalyticsBody(req, signal);
    if (!validAnalyticsRequest(input)) return json({ accepted: false }, 400);
    if (!input.event) return json({ accepted: true });
    const result = await client.rpc('record_product_analytics_v2', { p_event_id: input.eventId, p_event_name: input.event });
    if (result.error) return json({ accepted: false }, 503);
    return json({ accepted: result.data === true });
  } catch { return json({ accepted: false }, 503); }
});
