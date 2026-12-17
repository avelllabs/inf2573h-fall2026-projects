import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { hasSupabase } from '@/lib/env';

/** Tokens look like grid_mcp_<43 url-safe chars>; only the hash is stored. */
export const newToken = () => `grid_mcp_${randomBytes(32).toString('base64url')}`;
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const TOKEN_RE = /^grid_mcp_[A-Za-z0-9_-]{43}$/;

/** Service client for the MCP route. Every query it makes is scoped by user id. */
export function serviceDb() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!hasSupabase || !key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false },
  });
}

/** The user a bearer token belongs to, or null. Marks the token as used. */
export async function userForToken(token: string | null) {
  if (!token || !TOKEN_RE.test(token)) return null;
  const db = serviceDb();
  if (!db) return null;
  const { data } = await db
    .from('mcp_tokens')
    .select('id, user_id')
    .eq('token_hash', hashToken(token))
    .is('revoked_at', null)
    .maybeSingle();
  if (!data) return null;
  void db.from('mcp_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', data.id);
  return { id: data.user_id as string, db };
}
