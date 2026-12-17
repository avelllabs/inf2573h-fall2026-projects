import { NextResponse } from 'next/server';
import { identity } from '@/lib/supabase/server';
import { loadWorkspace, execute } from '@/lib/repository';
import { commandSchema } from '@/lib/commands';
import { safeRequest } from '@/lib/security';
export async function GET() {
  const user = await identity();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  try {
    return NextResponse.json(
      user.demo
        ? { demo: true, id: user.id }
        : { demo: false, workspace: await loadWorkspace(user.id) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { error: 'We could not load your workspace. Please try again.' },
      { status: 503 },
    );
  }
}
export async function POST(req: Request) {
  const user = await identity();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  try {
    safeRequest(req);
    const command = commandSchema.parse(await req.json());
    if (!user.demo) await execute(command, user.id);
    return NextResponse.json(
      user.demo ? { ok: true } : { workspace: await loadWorkspace(user.id) },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Your change could not be saved.' },
      { status: 400 },
    );
  }
}
