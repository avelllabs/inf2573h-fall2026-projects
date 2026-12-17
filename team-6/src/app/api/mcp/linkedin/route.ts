/*
 * Grid's LinkedIn connector, as an MCP endpoint (Streamable HTTP, JSON responses).
 *   In Grid:   the Connect LinkedIn step calls it with the signed-in session (same origin only).
 *   In Claude: <site>/api/mcp/linkedin  with  Authorization: Bearer <token from Settings → Connectors>
 * "Try it with sample data" (and the token "demo" where sample data is allowed) gets the sample
 * workspace's connections, read-only.
 */
import { NextResponse } from 'next/server';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import {
  handleLinkedIn,
  SAMPLE_CONNECTIONS,
  type Connection,
  type LinkedInCtx,
  type LinkedInIdentity,
} from '@/lib/mcp/linkedin';
import { userForToken } from '@/lib/mcp/auth';
import { identity as sessionIdentity, supabase } from '@/lib/supabase/server';
import { sampleAllowed } from '@/lib/env';
import { safeRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';

const sampleCtx: LinkedInCtx = {
  identity: async () => ({
    connected: false,
    signed_in_with: 'sample',
    name: null,
    email: null,
    picture: null,
  }),
  list: async () => SAMPLE_CONNECTIONS,
  replace: async () => {
    throw new Error('The sample workspace is read-only. Sign in to import your own export.');
  },
};

function identityOf(u: User | null | undefined): LinkedInIdentity {
  const providers = [
    ...(u?.identities || []).map((i) => i.provider),
    String(u?.app_metadata?.provider || ''),
  ];
  const meta = (u?.user_metadata || {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const linkedin = providers.includes('linkedin_oidc');
  return {
    connected: linkedin,
    signed_in_with: linkedin
      ? 'linkedin'
      : providers.includes('google')
        ? 'google'
        : providers.includes('azure')
          ? 'microsoft'
          : 'email',
    name: str(meta.name) || str(meta.full_name),
    email: u?.email ?? str(meta.email),
    picture: str(meta.picture) || str(meta.avatar_url),
  };
}

/** Every query is scoped to this user id, whichever client runs it. */
function dbCtx(db: SupabaseClient, userId: string, who: () => Promise<User | null>): LinkedInCtx {
  return {
    identity: async () => identityOf(await who()),
    list: async () => {
      const { data, error } = await db
        .from('linkedin_connections')
        .select('name, position, company, url, connected_on')
        .eq('user_id', userId)
        .order('name')
        .limit(5000);
      if (error) throw new Error('Grid could not read your connections.');
      return (data || []) as Connection[];
    },
    replace: async (rows) => {
      const del = await db.from('linkedin_connections').delete().eq('user_id', userId);
      if (del.error) throw new Error('Grid could not update your connections.');
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await db.from('linkedin_connections').insert(
          rows.slice(i, i + 500).map((r) => ({
            user_id: userId,
            name: r.name,
            position: r.position || '',
            company: r.company || '',
            url: r.url || null,
            connected_on: r.connected_on || null,
          })),
        );
        if (error) throw new Error('Grid could not save your connections.');
      }
      return rows.length;
    },
  };
}

async function context(req: Request): Promise<LinkedInCtx | null> {
  const token =
    req.headers
      .get('authorization')
      ?.replace(/^Bearer\s+/i, '')
      .trim() || null;
  if (token) {
    if (sampleAllowed && token === 'demo') return sampleCtx;
    const user = await userForToken(token);
    if (!user) return null;
    return dbCtx(user.db, user.id, async () => {
      const { data } = await user.db.auth.admin.getUserById(user.id);
      return data.user;
    });
  }
  // No token: Grid's own page, with the signed-in session. Same origin only.
  const me = await sessionIdentity();
  if (!me) return null;
  safeRequest(req);
  if (me.demo) return sampleCtx;
  const db = await supabase();
  return dbCtx(db, me.id, async () => (await db.auth.getUser()).data.user);
}

export async function POST(req: Request) {
  let ctx: LinkedInCtx | null;
  try {
    ctx = await context(req);
  } catch {
    return NextResponse.json({ error: 'Request not allowed.' }, { status: 403 });
  }
  if (!ctx)
    return NextResponse.json(
      { error: 'Sign in to Grid, or add a Grid token: Authorization: Bearer <token>.' },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer realm="grid"' } },
    );
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400 },
    );
  }
  const c = ctx;
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleLinkedIn(m, c)))).filter(Boolean);
    return out.length ? NextResponse.json(out) : new Response(null, { status: 202 });
  }
  const out = await handleLinkedIn(body, c);
  return out ? NextResponse.json(out) : new Response(null, { status: 202 });
}

export function GET() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } });
}
