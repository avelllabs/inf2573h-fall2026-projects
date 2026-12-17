import type { Metadata } from 'next';
import { MarketingHeader, MarketingFooter } from '@/components/marketing';
export const metadata: Metadata = {
  title: 'Terms',
  description: 'Draft terms for using Grid as a conversation preparation and reflection tool.',
  alternates: { canonical: '/terms' },
};
export default function Page() {
  return (
    <>
      <MarketingHeader />
      <main id="main" className="prose">
        <span className="eyebrow">A FEW SHARED EXPECTATIONS</span>
        <h1>Terms of use.</h1>
        <div className="notice">
          Draft terms · October 15, 2026. Human legal review is required before launch.
        </div>
        <h2>What Grid offers</h2>
        <p>
          Grid helps you prepare for conversations, organize your own notes, and reflect on your
          practice. AI-generated suggestions can be inaccurate and must be reviewed before use. They
          are not professional, financial, legal, medical, hiring, or career-outcome advice.
          Reflections are practice prompts, not assessments of your worth or of another person.
        </p>
        <h2>Your account and content</h2>
        <p>
          You are responsible for your account and for having permission to enter the information
          you share. Do not upload unlawful content, highly sensitive third-party details, or
          content that infringes someone’s rights. You retain ownership of your notes and grant only
          the permissions needed to process them for the service. Minimum age, local eligibility
          rules, and the contracting entity must be finalized before launch.
        </p>
        <h2>You remain in control</h2>
        <p>
          Grid never sends messages or emails for you. Follow-up drafts are copy-only. You decide
          whether to use suggestions, what commitments to make, and how to communicate. Do not use
          the service to deceive, harass, scrape personal data, or bypass security or usage limits.
        </p>
        <h2>Plans and payments</h2>
        <p>
          The Free plan includes 3 conversation cycles each calendar month in UTC and up to 5
          people. Pro is listed at $9 per month or $79 per year in USD, plus applicable taxes.
          Billing is feature-flagged and restricted to Stripe test mode in this MVP. Production
          payment terms, renewal notices, refund rules, cancellation rights, and applicable consumer
          protections require review before accepting live payments. Existing data remains viewable
          and exportable after a downgrade.
        </p>
        <h2>Availability and closure</h2>
        <p>
          Service availability and AI output quality are not guaranteed. You can export your data
          and request account deletion in Settings. Deletion cancels active billing first. If
          cancellation fails, deletion stops and displays an error rather than silently leaving a
          paid subscription active.
        </p>
        <h2>Legal details still to finalize</h2>
        <p>
          These placeholder terms do not yet establish the operating entity, governing law, dispute
          process, liability limitations, warranties, or all required statutory rights. Nothing here
          is intended to exclude rights that cannot legally be excluded. Complete legal review
          before public launch.
        </p>
        <h2>Contact</h2>
        <p>
          Questions can be directed to <a href="mailto:grid.ai.toronto@gmail.com">grid.ai.toronto@gmail.com</a>.
          Replace this placeholder with a monitored support address.
        </p>
      </main>
      <MarketingFooter />
    </>
  );
}
