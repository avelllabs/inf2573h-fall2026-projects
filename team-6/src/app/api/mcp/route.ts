/*
 * Grid's MCP endpoint (Streamable HTTP, JSON responses). Connect Claude to
 *   <site>/api/mcp   with header   Authorization: Bearer <token from Settings → Connectors>
 * In local demo mode (no Supabase) the token "demo" reads the sample workspace, read-only.
 */
import { NextResponse } from 'next/server';
import { handle, type Ctx } from '@/lib/mcp/protocol';
import { userForToken } from '@/lib/mcp/auth';
import { loadWorkspace } from '@/lib/repository';
import { sampleAllowed } from '@/lib/env';
import { demoWorkspace } from '@/lib/seed';

export const dynamic = 'force-dynamic';
const DEMO_ID = '00000000-0000-4000-7000-00000000d3e0';

const unauthorized = () =>
  NextResponse.json(
    {
      error:
        'Add a Grid token: Authorization: Bearer <token>. Create one in Settings → Connectors.',
    },
    { status: 401, headers: { 'WWW-Authenticate': 'Bearer realm="grid"' } },
  );

async function context(req: Request): Promise<Ctx | null> {
  const token =
    req.headers
      .get('authorization')
      ?.replace(/^Bearer\s+/i, '')
      .trim() || null;
  const now = Date.now();
  if (sampleAllowed && token === 'demo') {
    const w = demoWorkspace(DEMO_ID, 'Alex');
    return {
      now,
      load: async () => w,
      apply: async () => {
        throw new Error('The demo workspace is read-only.');
      },
    };
  }
  const user = await userForToken(token);
  if (!user) return null;
  return {
    now,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    load: () => loadWorkspace(user.id, user.db as any),
    apply: async (c) => {
      const { error } = await user.db
        .from(c.table)
        .update(c.set)
        .eq('id', c.id)
        .eq('user_id', user.id);
      if (error) throw new Error('Grid could not save that change.');
    },
  };
}

export async function POST(req: Request) {
  const ctx = await context(req);
  if (!ctx) return unauthorized();
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400 },
    );
  }
  try {
    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map((m) => handle(m, ctx)))).filter(Boolean);
      return out.length ? NextResponse.json(out) : new Response(null, { status: 202 });
    }
    const out = await handle(body, ctx);
    return out ? NextResponse.json(out) : new Response(null, { status: 202 });
  } catch (e) {
    const id = (body as { id?: string | number })?.id ?? null;
    return NextResponse.json({
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: e instanceof Error ? e.message : 'Internal error' },
    });
  }
}

/** No server-initiated stream: this server only answers requests. */
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } });
}
export function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } });
}
