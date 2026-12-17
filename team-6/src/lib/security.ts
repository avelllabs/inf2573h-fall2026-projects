import { siteUrl } from './env';
export function safeRequest(req: Request) {
  const origin = req.headers.get('origin');
  if (origin) {
    let expected = '';
    try {
      expected = new URL(siteUrl).origin;
    } catch {
      /* malformed configuration has no trusted origin */
    }
    const host = req.headers.get('host');
    const sameHost = host && (origin === `http://${host}` || origin === `https://${host}`);
    const localHost = (value: string) => {
      try {
        const u = new URL(value);
        return (
          process.env.NODE_ENV !== 'production' &&
          ['localhost', '127.0.0.1', '::1'].includes(u.hostname)
        );
      } catch {
        return false;
      }
    };
    if (
      origin !== new URL(req.url).origin &&
      origin !== expected &&
      !sameHost &&
      !(localHost(origin) && localHost(req.url))
    )
      throw new Error('Request origin is not allowed.');
  }
  if (Number(req.headers.get('content-length') || 0) > 250000)
    throw new Error('Request is too large.');
}
const hits = new Map<string, { count: number; reset: number }>();
/** Fixed one-hour window per key. `limit` defaults to the AI routes' 20 an hour. */
export function rateLimit(key: string, now = Date.now(), limit = 20) {
  const prior = hits.get(key);
  if (!prior || prior.reset <= now) {
    if (hits.size > 10000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    hits.set(key, { count: 1, reset: now + 3600000 });
    return true;
  }
  if (prior.count >= limit) return false;
  prior.count++;
  return true;
}
export function cleanNotes(raw: string) {
  const notes = raw.trim();
  if (notes.length < 40 || notes.split(/\s+/).length < 8)
    throw new Error(
      'Add a little more detail: what did you discuss, learn, or agree to do? Aim for at least a couple of sentences.',
    );
  return { notes: notes.slice(0, 20000), truncated: notes.length > 20000 };
}
