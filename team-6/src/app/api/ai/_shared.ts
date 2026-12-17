import 'server-only';
import { NextResponse } from 'next/server';
import { identity } from '@/lib/supabase/server';
import { loadWorkspace } from '@/lib/repository';
import { rateLimit, safeRequest } from '@/lib/security';
import type { Workspace } from '@/lib/types';

/** Shared guard for AI routes: identity, request safety, rate limit, and the caller's workspace. */
export async function aiContext(req: Request, demoState: unknown, limit = 20) {
  const user = await identity();
  if (!user) return { error: NextResponse.json({ error: 'Please sign in.' }, { status: 401 }) };
  safeRequest(req);
  if (!rateLimit(limit === 20 ? user.id : `${user.id}:${limit}`, Date.now(), limit))
    return {
      error: NextResponse.json(
        { error: 'Let’s take a short break. You can make 20 AI requests per hour.' },
        { status: 429 },
      ),
    };
  if (
    !process.env.AI_API_KEY &&
    process.env.NODE_ENV === 'production' &&
    !user.demo &&
    process.env.AI_FALLBACK !== '1'
  )
    return {
      error: NextResponse.json(
        { error: 'AI is not configured yet. Please try again later.', unavailable: true },
        { status: 503 },
      ),
    };
  const w = user.demo ? (demoState as Workspace) : await loadWorkspace(user.id);
  if (!w?.profile || !Array.isArray(w.people) || !Array.isArray(w.chats))
    return {
      error: NextResponse.json({ error: 'Please reload your workspace.' }, { status: 400 }),
    };
  // Belt and braces: a demo payload may only describe the demo user's own workspace.
  if (user.demo && w.profile.id && w.profile.id !== user.id) w.profile.id = user.id;
  return { user, w };
}
export const failure = (e: unknown) =>
  NextResponse.json(
    { error: e instanceof Error ? e.message : 'Something went wrong. Please try again.' },
    { status: 400 },
  );
