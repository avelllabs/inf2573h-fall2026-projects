import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import postgres from 'npm:postgres@3.4.9';
import type { HaulItem } from './items.ts';

const authIssuer = new URL('/auth/v1', Deno.env.get('SUPABASE_URL')!).href;
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, {
  prepare: false,
  max: 1,
  idle_timeout: 10,
  connect_timeout: 4,
  fetch_types: false,
});

type ScanIdentity = { userId: string; sessionId: string | null };
interface ScanRecord {
  kind: string | null;
  model: string;
  prompt_version: string;
  trace_id: string;
  items: HaulItem[];
  photo_path: string | null;
}

type ScanStatus =
  | { status: 'ready' | 'scan_limit' | 'unauthorized' | 'id_conflict' }
  | { status: 'saved'; kind: string | null; items: HaulItem[] };

export function uuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

export async function authenticateScan(admin: SupabaseClient, token: string): Promise<ScanIdentity | null> {
  const { data } = await admin.auth.getClaims(token);
  const claims = data?.claims;
  if (!claims) return null;
  // getClaims verifies signatures and expiration. On asymmetric projects JWKS
  // is cached. Session state is checked by Postgres before using these claims.
  if (claims.iss === authIssuer && claims.role === 'authenticated' && claims.aud === 'authenticated'
    && uuid(claims.sub) && uuid(claims.session_id)
    && (claims.nbf === undefined || (typeof claims.nbf === 'number' && claims.nbf <= Date.now() / 1000))) {
    return { userId: claims.sub, sessionId: claims.session_id };
  }
  // Keep Auth responsible for token formats outside the app's normal session.
  const { data: { user } } = await admin.auth.getUser(token);
  return user ? { userId: user.id, sessionId: null } : null;
}

export async function processScan(identity: ScanIdentity, scanId: string, result?: ScanRecord) {
  const [row] = await sql<{ outcome: ScanStatus }[]>`
    select public.process_haul_scan(
      ${identity.userId}::uuid, ${identity.sessionId}::uuid, ${scanId}::uuid,
      ${result ? JSON.stringify(result) : null}::text::jsonb
    ) as outcome
  `;
  return row.outcome;
}
