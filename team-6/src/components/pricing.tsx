'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Check, ArrowUpRight } from 'lucide-react';
import { plans } from '@/lib/entitlements';
import { jsonRequest } from './workspace';
import { Button } from './ui/button';
export function PricingCards({ billing = false }: { billing?: boolean }) {
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('monthly');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function upgrade() {
    setBusy(true);
    setError('');
    try {
      const result = await jsonRequest('/api/billing', { action: 'checkout', interval });
      window.location.assign(result.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="billing-toggle" aria-label="Billing interval">
        <button
          className={interval === 'monthly' ? 'active' : ''}
          aria-pressed={interval === 'monthly'}
          onClick={() => setInterval('monthly')}
        >
          Monthly
        </button>
        <button
          className={interval === 'yearly' ? 'active' : ''}
          aria-pressed={interval === 'yearly'}
          onClick={() => setInterval('yearly')}
        >
          Yearly · save ${plans.pro.monthly * 12 - plans.pro.yearly}
        </button>
      </div>
      <div className="pricing-grid">
        {(['free', 'pro'] as const).map((key) => (
          <article className={`price-card ${key === 'pro' ? 'price-pro' : ''}`} key={key}>
            <span className="eyebrow">
              {key === 'free' ? 'FOR INDIVIDUALS' : 'FOR ACTIVE NETWORKERS'}
            </span>
            <h2 style={{ marginTop: 16, fontSize: 30 }}>{plans[key].name}</h2>
            <div className="price">
              ${plans[key][interval]}
              <span>{key === 'free' ? '' : interval === 'yearly' ? ' / year' : ' / month'}</span>
            </div>
            <p className="subtle">
              {key === 'free'
                ? 'Everything you need to start.'
                : interval === 'yearly'
                  ? `About $${(plans.pro.yearly / 12).toFixed(2)} per month, billed yearly.`
                  : 'Unlimited people and conversations.'}
            </p>
            <ul>
              {plans[key].features.map((f) => (
                <li key={f}>
                  <Check size={16} />
                  {f}
                </li>
              ))}
            </ul>
            {key === 'free' ? (
              <Button asChild variant="secondary">
                <Link href="/login">
                  Get started <ArrowUpRight size={15} />
                </Link>
              </Button>
            ) : billing ? (
              <Button disabled={busy} onClick={() => void upgrade()}>
                Upgrade to Pro <ArrowUpRight size={15} />
              </Button>
            ) : (
              <Button asChild>
                <Link href="/login">
                  Create an account <ArrowUpRight size={15} />
                </Link>
              </Button>
            )}
            {key === 'pro' && !billing && (
              <p className="hint" style={{ marginTop: 12, textAlign: 'center' }}>
                Pro checkout opens once billing is configured.
              </p>
            )}
          </article>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="hint">
        Prices in USD. Starter limits reset on the first of each month (UTC). Viewing and exporting
        existing data is always available. No messages are ever sent for you.
      </p>
    </>
  );
}
