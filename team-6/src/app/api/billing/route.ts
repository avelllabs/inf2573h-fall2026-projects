import { NextResponse } from 'next/server';
import { z } from 'zod';
import { identity } from '@/lib/supabase/server';
import { loadWorkspace } from '@/lib/repository';
import { stripe } from '@/lib/stripe';
import { billingEnabled, siteUrl } from '@/lib/env';
import { safeRequest } from '@/lib/security';
export async function POST(req: Request) {
  const user = await identity();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (!billingEnabled || user.demo)
    return NextResponse.json(
      { error: 'Billing is not enabled in this workspace. Your existing data stays available.' },
      { status: 503 },
    );
  try {
    safeRequest(req);
    const input = z
      .object({
        action: z.enum(['checkout', 'portal']),
        interval: z.enum(['monthly', 'yearly']).default('monthly'),
      })
      .parse(await req.json());
    const s = await loadWorkspace(user.id);
    const client = stripe();
    if (input.action === 'portal') {
      if (!s.subscription.stripe_customer_id) throw new Error('No billing account yet.');
      const session = await client.billingPortal.sessions.create({
        customer: s.subscription.stripe_customer_id,
        return_url: siteUrl + '/app/settings',
      });
      return NextResponse.json({ url: session.url });
    }
    if (s.subscription.plan === 'pro')
      throw new Error('You already have Pro. Manage your subscription in Settings.');
    const price =
      input.interval === 'yearly'
        ? process.env.STRIPE_PRICE_YEARLY
        : process.env.STRIPE_PRICE_MONTHLY;
    if (!price) throw new Error('This plan has not been configured yet.');
    const session = await client.checkout.sessions.create(
      {
        mode: 'subscription',
        line_items: [{ price, quantity: 1 }],
        ...(s.subscription.stripe_customer_id
          ? { customer: s.subscription.stripe_customer_id }
          : { customer_email: user.email }),
        client_reference_id: user.id,
        metadata: { user_id: user.id },
        subscription_data: { metadata: { user_id: user.id } },
        success_url: siteUrl + '/app/settings?billing=success',
        cancel_url: siteUrl + '/pricing',
        allow_promotion_codes: true,
      },
      { idempotencyKey: `checkout-${user.id}-${input.interval}-${Math.floor(Date.now() / 60000)}` },
    );
    return NextResponse.json({ url: session.url });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
