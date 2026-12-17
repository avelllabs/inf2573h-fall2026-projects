/** Operational accounting only. Never retain request/response payloads, headers or provider IDs. */
export type AiFeature = 'coach' | 'food_photo' | 'chat_image' | 'chat_transcribe' | 'body_advice' | 'nutrition_advice';
type Row = {
  attempt_id: string; started_at: string; model: string | null;
  status: 'response_unreadable' | 'provider_completed' | 'provider_incomplete' | 'http_error' | 'network_error' | 'aborted';
  http_status: number | null; duration_ms: number; input_tokens: number | null; output_tokens: number | null;
  cached_input_tokens: number | null; cache_write_tokens: number | null;
  usage_status: 'complete' | 'partial' | 'missing' | 'invalid';
  estimated_cost_usd: number | null; price_version: string | null;
  cost_status: 'estimated' | 'usage_missing' | 'price_missing' | 'unsupported_billing';
};
type Context = { userId: string; requestId: string; feature: AiFeature; serverUrl: string; serviceKey: string; priceCatalog?: string; beforeSend?: () => Promise<void> };
type Price = { input_per_million: number; cached_input_per_million: number; output_per_million: number };
type Prices = { version: string; models: Record<string, Price> };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown): number | null => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 100000000 ? v as number : null;
const modelName = (v: unknown): string | null => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(v) ? v : null;

/** Exact server-authored prices only. An absent/malformed catalog never becomes a zero-dollar estimate. */
export function parseUsagePrices(text?: string): Prices | null {
  if (!text || text.length > 16000) return null;
  try {
    const v: unknown = JSON.parse(text);
    if (!object(v) || Object.keys(v).sort().join(',') !== 'currency,models,version' || v.currency !== 'USD' ||
      typeof v.version !== 'string' || !/^[a-zA-Z0-9._-]{1,80}$/.test(v.version) || !object(v.models) || Object.keys(v.models).length > 40) return null;
    const models: Record<string, Price> = Object.create(null);
    for (const [name, value] of Object.entries(v.models)) {
      if (!modelName(name) || !object(value) || Object.keys(value).sort().join(',') !== 'cached_input_per_million,input_per_million,output_per_million' ||
        Object.values(value).some(rate => typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 100000)) return null;
      models[name] = value as Price;
    }
    return { version: v.version, models };
  } catch { return null; }
}

export function usageProjection(body: unknown) {
  const usage = object(body) && object(body.usage) ? body.usage : null;
  const details = usage && object(usage.input_tokens_details) ? usage.input_tokens_details : null;
  const input_tokens = count(usage?.input_tokens), output_tokens = count(usage?.output_tokens);
  const cached_input_tokens = count(details?.cached_tokens), cache_write_tokens = count(details?.cache_write_tokens);
  const values = [input_tokens, output_tokens, cached_input_tokens, cache_write_tokens];
  const invalid = !!usage && ((input_tokens !== null && cached_input_tokens !== null && cached_input_tokens > input_tokens) ||
    (input_tokens !== null && cache_write_tokens !== null && cache_write_tokens > input_tokens) ||
    ('input_tokens' in usage && input_tokens === null) || ('output_tokens' in usage && output_tokens === null) ||
    !!details && (('cached_tokens' in details && cached_input_tokens === null) || ('cache_write_tokens' in details && cache_write_tokens === null)));
  return { input_tokens: invalid ? null : input_tokens, output_tokens: invalid ? null : output_tokens,
    cached_input_tokens: invalid ? null : cached_input_tokens, cache_write_tokens: invalid ? null : cache_write_tokens,
    usage_status: invalid ? 'invalid' as const : values.every(v => v !== null) ? 'complete' as const : values.some(v => v !== null) ? 'partial' as const : 'missing' as const };
}

/** Fetch returns the original Response. Providers report only after their existing bounded JSON read. */
export function createAiUsage(context: Context, send: typeof fetch = fetch, persist: typeof fetch = fetch) {
  const rows: Row[] = [], pending = new WeakMap<Response, { row: Row; started: number }>();
  const prices = parseUsagePrices(context.priceCatalog);
  const now = () => Date.now();
  const elapsed = (start: number) => Math.max(0, Math.min(300000, now() - start));
  const tracked: typeof fetch & { observeUsage?: (response: Response, body: unknown) => void } = async (input, init) => {
    // The adapter only accounts the two fixed inference endpoints; database calls are never wrapped.
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!['https://api.openai.com/v1/responses', 'https://api.openai.com/v1/audio/transcriptions'].includes(url)) return send(input, init);
    // A withdrawn consent is not an attempted external model call.
    await context.beforeSend?.();
    const started = now();
    let model: string | null = null;
    try {
      const request = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      model = modelName(object(request) ? request.model : init?.body instanceof FormData ? init.body.get('model') : null);
    } catch { /* A malformed request cannot supply a model label. */ }
    const row: Row = { attempt_id: crypto.randomUUID(), started_at: new Date(started).toISOString(), model,
      status: 'response_unreadable', http_status: null, duration_ms: 0, input_tokens: null, output_tokens: null,
      cached_input_tokens: null, cache_write_tokens: null, usage_status: 'missing', estimated_cost_usd: null, price_version: null, cost_status: 'usage_missing' };
    if (rows.length < 8) rows.push(row);
    try {
      const response = await send(input, init);
      row.http_status = response.status; row.duration_ms = elapsed(started);
      if (!response.ok) row.status = 'http_error';
      pending.set(response, { row, started });
      return response;
    } catch (error) {
      row.duration_ms = elapsed(started);
      row.status = init?.signal?.aborted || error instanceof Error && ['AbortError','TimeoutError'].includes(error.name) ? 'aborted' : 'network_error';
      throw error; // Preserve consent errors, cancellation and the provider's own safe mapping.
    }
  };
  tracked.observeUsage = (response, body) => {
    const item = pending.get(response); if (!item) return;
    pending.delete(response);
    const row = item.row; row.duration_ms = elapsed(item.started);
    Object.assign(row, usageProjection(body));
    row.status = response.ok && object(body) && (body.status === 'completed' || context.feature === 'chat_transcribe' && typeof body.text === 'string') ? 'provider_completed' : 'provider_incomplete';
    // Keep only the model chosen by server code/configuration. A provider-controlled
    // string (even a syntactically valid slug) must not become an analytics label.
    const price = row.model ? prices?.models[row.model] : null;
    if (context.feature === 'chat_transcribe' || row.cache_write_tokens !== null && row.cache_write_tokens > 0) row.cost_status = 'unsupported_billing';
    else if (row.usage_status !== 'complete') row.cost_status = 'usage_missing';
    else if (!price || !prices) row.cost_status = 'price_missing';
    else {
      row.estimated_cost_usd = Number((((row.input_tokens! - row.cached_input_tokens!) * price.input_per_million + row.cached_input_tokens! * price.cached_input_per_million + row.output_tokens! * price.output_per_million) / 1000000).toFixed(10));
      row.price_version = prices.version; row.cost_status = 'estimated';
    }
  };
  let flushed = false;
  return {
    fetch: tracked,
    async flush() {
      if (flushed || !rows.length) return; flushed = true;
      try {
        const url = new URL(context.serverUrl);
        if (url.protocol !== 'https:' || url.username || url.password) return;
        const response = await persist(new URL('/rest/v1/rpc/record_ai_usage_batch', url), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1500),
          headers: { apikey: context.serviceKey, Authorization: `Bearer ${context.serviceKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_user_id: context.userId, p_request_id: context.requestId, p_feature: context.feature, p_events: rows }) });
        void response.body?.cancel().catch(() => {});
        if (!response.ok) console.warn('ai_usage_write_failed');
      } catch { console.warn('ai_usage_write_failed'); }
    },
  };
}

export async function withAiUsage<T>(context: Context, send: typeof fetch, operation: (tracked: typeof fetch) => Promise<T>, persist: typeof fetch = fetch): Promise<T> {
  const usage = createAiUsage(context, send, persist);
  try { return await operation(usage.fetch); } finally { await usage.flush(); }
}
