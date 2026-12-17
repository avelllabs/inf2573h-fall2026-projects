import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { identity, supabase } from '@/lib/supabase/server';
import { loadWorkspace } from '@/lib/repository';
import { markdownExport } from '@/lib/export';
import { safeRequest } from '@/lib/security';
import { clearDemoSession } from '@/lib/session';
import { stripe } from '@/lib/stripe';
export async function GET(req: Request) {
  const user = await identity();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (user.demo)
    return NextResponse.json(
      { error: 'Use the export button in your local workspace.' },
      { status: 400 },
    );
  try {
    const s = await loadWorkspace(user.id);
    const md = new URL(req.url).searchParams.get('format') === 'markdown';
    return new Response(md ? markdownExport(s) : JSON.stringify(s, null, 2), {
      headers: {
        'Content-Type': md ? 'text/markdown; charset=utf-8' : 'application/json',
        'Content-Disposition': `attachment; filename="grid-export.${md ? 'md' : 'json'}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Your export could not be prepared. Please try again.' },
      { status: 503 },
    );
  }
}
export async function POST(req: Request) {
  const user = await identity();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  try {
    safeRequest(req);
    const input = await req.json();
    if (input.confirm !== 'DELETE') throw new Error('Type DELETE to confirm.');
    if (!user.demo) {
      const s = await loadWorkspace(user.id);
      if (s.subscription.stripe_customer_id) {
        const client = stripe();
        const subscriptions = await client.subscriptions.list({
          customer: s.subscription.stripe_customer_id,
          status: 'all',
          limit: 100,
        });
        for (const sub of subscriptions.data)
          if (!['canceled', 'incomplete_expired'].includes(sub.status))
            await client.subscriptions.cancel(sub.id);
      }
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!key)
        throw new Error(
          'Account deletion is not configured. Contact support; your account has not been removed.',
        );
      const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
        auth: { persistSession: false },
      });
      const { error } = await admin.auth.admin.deleteUser(user.id, false);
      if (error) throw new Error('Account deletion failed. Please try again or contact support.');
      await (await supabase()).auth.signOut();
    }
    await clearDemoSession();
    return NextResponse.json({ deleted: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
