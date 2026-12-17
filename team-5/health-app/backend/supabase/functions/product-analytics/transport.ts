import { analyticsUuid, productAnalyticsEvents, type ProductAnalyticsEvent } from '../../../../shared/product-analytics.ts';

type Delivery = { event_id: string; subject_id: string; event_name: ProductAnalyticsEvent; created_at: string };
type Configuration = { token: string; host: string; environment: 'test' | 'production'; release: string };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Bound allocation even when Content-Length is absent or deliberately incorrect. */
export async function readAnalyticsBody(req: Request, signal: AbortSignal): Promise<unknown> {
  if (Number(req.headers.get('Content-Length') ?? 0) > 512 || !req.body) throw new Error('INVALID_ANALYTICS_REQUEST');
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = []; let length = 0;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    for (;;) {
      const { value, done } = await reader.read(); signal.throwIfAborted();
      if (done) break;
      length += value.byteLength;
      if (length > 512) throw new Error('INVALID_ANALYTICS_REQUEST');
      chunks.push(value);
    }
    const bytes = new Uint8Array(length); let position = 0;
    for (const chunk of chunks) { bytes.set(chunk, position); position += chunk.byteLength; }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } finally { signal.removeEventListener('abort', abort); await reader.cancel().catch(() => {}); }
}

/** Only deployment configuration chooses the destination. No URL or arbitrary props from callers. */
export function analyticsConfiguration(env: (name: string) => string | undefined): Configuration | null {
  const token = env('POSTHOG_PROJECT_TOKEN'), host = env('POSTHOG_HOST'), environment = env('POSTHOG_ENVIRONMENT'), release = env('POSTHOG_RELEASE');
  if (!token || !host || !['test', 'production'].includes(environment ?? '') || !release || !/^[A-Za-z0-9._-]{1,80}$/.test(release)) return null;
  if (!['https://us.i.posthog.com', 'https://eu.i.posthog.com'].includes(host)) return null;
  return { token, host, environment: environment as Configuration['environment'], release };
}
export function validAnalyticsDelivery(v: unknown): v is Delivery {
  return record(v) && Object.keys(v).length === 4 && analyticsUuid(v.event_id) && analyticsUuid(v.subject_id) &&
    productAnalyticsEvents.includes(v.event_name as ProductAnalyticsEvent) && typeof v.created_at === 'string' && Number.isFinite(Date.parse(v.created_at));
}
/** Construct a fresh object: never spread database rows or user/client properties onto the wire. */
export function analyticsCaptureBody(row: unknown, config: Configuration) {
  if (!validAnalyticsDelivery(row)) throw new Error('INVALID_ANALYTICS_DELIVERY');
  return { api_key: config.token, event: row.event_name, uuid: row.event_id,
    distinct_id: row.subject_id, timestamp: new Date(row.created_at).toISOString(),
    properties: { $process_person_profile: false, $geoip_disable: true, $ip: null,
      environment: config.environment, release: config.release, schema_version: 1 } };
}
export async function captureAnalytics(row: unknown, config: Configuration, send: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await send(`${config.host}/i/v0/e/`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(analyticsCaptureBody(row, config)), signal: AbortSignal.timeout(2000), redirect: 'error' });
    return response.ok;
  } catch { return false; }
}
