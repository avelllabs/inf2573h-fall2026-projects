import type { Metadata } from 'next';
import { MarketingHeader, MarketingFooter } from '@/components/marketing';
import { PricingCards } from '@/components/pricing';
import { billingEnabled } from '@/lib/env';
export const metadata: Metadata = {
  title: 'Simple pricing',
  description:
    'Start free with 3 conversations a month. Get more room with Grid Pro for $9/month or $79/year.',
  alternates: { canonical: '/pricing' },
};
export default function Page() {
  return (
    <>
      <MarketingHeader />
      <main id="main" className="page-container">
        <span className="eyebrow">GO AT YOUR OWN PACE</span>
        <h1>
          Small beginnings.
          <br />
          <em>Room to grow.</em>
        </h1>
        <p className="page-intro">
          A little help for your next conversation. A steady companion for the ones after that.
        </p>
        <PricingCards billing={billingEnabled} />
      </main>
      <MarketingFooter />
    </>
  );
}
