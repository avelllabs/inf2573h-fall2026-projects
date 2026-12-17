import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';
import { stripe } from '@/lib/stripe';
import { billingEnabled } from '@/lib/env';
export async function POST(req: Request) {
  if (!billingEnabled) return NextResponse.json({ error: 'Billing disabled' }, { status: 503 });
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(
      await req.text(),
      req.headers.get('stripe-signature') || '',
      process.env.STRIPE_WEBHOOK_SECRET || '',
    );
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }
  if (event.livemode)
    return NextResponse.json({ error: 'Live events are disabled in this MVP' }, { status: 400 });
  try {
    const db = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );
    if (
      [
        'customer.subscription.created',
        'customer.subscription.updated',
        'customer.subscription.deleted',
      ].includes(event.type)
    ) {
      const sub = event.data.object as Stripe.Subscription;
      const user_id = sub.metadata.user_id;
      if (!user_id) throw new Error('Subscription is missing user metadata');
      const owner = await db.from('profiles').select('id').eq('id', user_id).maybeSingle();
      if (owner.error) throw owner.error;
      if (!owner.data) return NextResponse.json({ received: true });
      const active = ['active', 'trialing'].includes(sub.status);
      const end = sub.items.data[0]?.current_period_end;
      const { error } = await db.rpc('apply_subscription_event', {
        event_id: event.id,
        event_time: event.created,
        payload: {
          user_id,
          plan: active ? 'pro' : 'free',
          status: sub.status,
          stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
          stripe_subscription_id: sub.id,
          current_period_end: end ? new Date(end * 1000).toISOString() : null,
        },
      });
      if (error) throw error;
    }
    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json(
      { error: 'Webhook processing failed; retry safely.' },
      { status: 500 },
    );
  }
}
