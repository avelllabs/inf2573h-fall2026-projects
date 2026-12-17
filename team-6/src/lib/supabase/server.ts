import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { hasSupabase, sampleAllowed } from '@/lib/env';
export async function supabase() {
  if (!hasSupabase) throw new Error('Supabase is not configured');
  const jar = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (items) => {
          try {
            items.forEach(({ name, value, options }) => jar.set(name, value, options));
          } catch {
            /* Server components cannot mutate cookies; proxy refreshes. */
          }
        },
      },
    },
  );
}
export async function identity() {
  if (hasSupabase) {
    const db = await supabase();
    const {
      data: { user },
      error,
    } = await db.auth.getUser();
    if (!error && user) return { id: user.id, email: user.email, demo: false };
  }
  // A separate opaque demo cookie is isolated from production account sessions.
  const token = (await cookies()).get('grid-demo')?.value;
  return sampleAllowed && token && /^[a-f0-9-]{36}$/.test(token)
    ? { id: token, email: 'demo@grid.local', demo: true }
    : null;
}
