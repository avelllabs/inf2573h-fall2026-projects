import 'server-only';
import Stripe from 'stripe';
export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !key.startsWith('sk_test_'))
    throw new Error('Billing requires a Stripe test-mode secret key.');
  return new Stripe(key);
}
