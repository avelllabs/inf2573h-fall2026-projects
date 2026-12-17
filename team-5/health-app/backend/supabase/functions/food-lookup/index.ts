import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import snapshot from './catalog.generated.json' with { type: 'json' };
import { makeCatalog, type CatalogSnapshot } from './catalog.ts';
import { parseFoodLookupRequest } from './contract.ts';
import { FoodLookupError, lookupBarcode, readSmallJson } from './off.ts';

// JSON modules infer arrays rather than tuple lengths. The reproducible release
// is fully validated against the shared facts contract by the catalog tests.
const catalog = makeCatalog(snapshot as unknown as CatalogSnapshot);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
function json(value: unknown, status = 200) { return new Response(JSON.stringify(value), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }); }
function keyFromMap(name: string, legacy: string) {
  try { const key = JSON.parse(Deno.env.get(name) ?? '{}').default; if (typeof key === 'string' && key) return key; } catch { /* Legacy deployments use single-key variables. */ }
  return Deno.env.get(legacy) ?? '';
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST.' } }, 405);
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(15000)]);
  const boundedFetch: typeof fetch = (url, options) => fetch(url, { ...options, signal: options?.signal ? AbortSignal.any([options.signal, signal]) : signal });
  try {
    const url = Deno.env.get('SUPABASE_URL') ?? '';
    const publicKey = keyFromMap('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
    const secret = keyFromMap('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !publicKey || !secret) throw new FoodLookupError('LOOKUP_NOT_CONFIGURED', 503, 'The food library is being configured.');
    const authorization = req.headers.get('Authorization') ?? '';
    const bearer = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!bearer) throw new FoodLookupError('SIGN_IN_REQUIRED', 401, 'Sign in to use the food library.');
    const client = createClient(url, publicKey, { global: { headers: { Authorization: authorization }, fetch: boundedFetch }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await client.auth.getUser(bearer[1]);
    if (authError || !auth.user || auth.user.is_anonymous) throw new FoodLookupError('SIGN_IN_REQUIRED', 401, 'Sign in to use the food library.');
    if (!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) throw new FoodLookupError('INVALID_CONTENT_TYPE', 415, 'Send JSON food data.');
    const input = parseFoodLookupRequest(await readSmallJson(req, 4096, signal));
    const admin = createClient(url, secret, { global: { fetch: boundedFetch }, auth: { persistSession: false, autoRefreshToken: false } });
    // Stores user/time/request class only, never food queries or scanned barcodes.
    const { error: limitError } = await admin.rpc('reserve_food_lookup_request', { p_user_id: auth.user.id, p_barcode: input.action === 'barcode' });
    if (limitError) {
      if (limitError.message.includes('FOOD_LOOKUP_RATE_LIMIT')) throw new FoodLookupError('FOOD_LOOKUP_RATE_LIMIT', 429, 'Food lookup is busy. Wait a minute and try again.');
      throw new FoodLookupError('LOOKUP_UNAVAILABLE', 503, 'The food library is unavailable. You can enter a label manually.');
    }
    if (input.action === 'search') return json(catalog.search(input.query, input.locale));
    if (input.action === 'detail') return json(catalog.detail(input.id, input.locale));
    // Only a checked public product code leaves this service. No token, health
    // profile, user ID, query text, images or food diary is sent to Open Food Facts.
    return json(await lookupBarcode(input.barcode, boundedFetch, signal));
  } catch (error) {
    const safe = error instanceof FoodLookupError ? error : new FoodLookupError('LOOKUP_UNAVAILABLE', 503, 'Food lookup is unavailable. Try again or enter a label manually.');
    console.warn('food_lookup_failed', { code: safe.code });
    return json({ error: { code: safe.code, message: safe.message } }, safe.status);
  }
});
