/* Create, list and revoke the signed-in user's MCP tokens. The token itself is returned once. */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { identity, supabase } from '@/lib/supabase/server';
import { hashToken, newToken } from '@/lib/mcp/auth';
import { safeRequest } from '@/lib/security';

export async function GET() {
  const user = await identity();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (user.demo) return NextResponse.json({ demo: true, tokens: [] });
  const { data, error } = await (
    await supabase()
  )
    .from('mcp_tokens')
    .select('id, label, created_at, last_used_at')
    .is('revoked_at', null)
    .order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'Run the mcp_tokens migration.' }, { status: 503 });
  return NextResponse.json({ tokens: data });
}

export async function POST(req: Request) {
  const user = await identity();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  safeRequest(req);
  if (user.demo) return NextResponse.json({ token: 'demo', demo: true });
  const { label } = z
    .object({ label: z.string().trim().min(1).max(60).default('Claude') })
    .parse(await req.json().catch(() => ({})));
  const token = newToken();
  const { error } = await (
    await supabase()
  )
    .from('mcp_tokens')
    .insert({ user_id: user.id, token_hash: hashToken(token), label });
  if (error) return NextResponse.json({ error: 'Could not create a token.' }, { status: 503 });
  return NextResponse.json({ token });
}

export async function DELETE(req: Request) {
  const user = await identity();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  safeRequest(req);
  const { id } = z.object({ id: z.string().uuid() }).parse(await req.json());
  const { error } = await (
    await supabase()
  )
    .from('mcp_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', user.id);
  if (error) return NextResponse.json({ error: 'Could not revoke the token.' }, { status: 503 });
  return NextResponse.json({ ok: true });
}
