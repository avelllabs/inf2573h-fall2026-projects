import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase/server';
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  if (code) {
    const db = await supabase();
    const { data, error } = await db.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      // The profile row is created once, by a database trigger, when the account is created.
      // Never reset it here: a returning user keeps their onboarding, goal and name, and only a new
      // account (onboarded = false) goes through onboarding and the walkthrough.
      const meta = data.user.user_metadata || {};
      const name = String(meta.name || meta.full_name || data.user.email?.split('@')[0] || '');
      if (name) await db.from('profiles').update({ name }).eq('id', data.user.id).eq('name', '');
      return NextResponse.redirect(new URL('/app', req.url));
    }
  }
  return NextResponse.redirect(new URL('/login?error=expired', req.url));
}
