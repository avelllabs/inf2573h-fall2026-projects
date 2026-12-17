import type { Metadata } from 'next';
import { MarketingHeader, MarketingFooter } from '@/components/marketing';
export const metadata: Metadata = {
  title: 'Privacy',
  description:
    'How Grid handles your notes, account information, and AI requests. Draft for legal review.',
  alternates: { canonical: '/privacy' },
};
export default function Page() {
  return (
    <>
      <MarketingHeader />
      <main id="main" className="prose">
        <span className="eyebrow">YOUR TRUST MATTERS</span>
        <h1>Privacy, in plain language.</h1>
        <div className="notice">
          Draft policy · October 15, 2026. This placeholder needs human legal review before launch.
        </div>
        <h2>What you choose to keep</h2>
        <p>
          Grid stores the profile details, people, conversation goals, notes, generated content,
          actions, and memory edits you enter. Person details are user-entered. We do not scrape
          LinkedIn or other websites, record meetings, or access your contacts.
        </p>
        <h2>What AI receives</h2>
        <p>
          When you ask for a brief or reflection, relevant profile details, person details, prior
          relationship context, and notes are sent to the configured AI provider. Your notes are
          private to you and are not used to train AI models. The operator must verify this promise
          against the provider account and contractual settings before launch. AI suggestions may be
          incomplete or inaccurate.
        </p>
        <h2>Keep sensitive details out</h2>
        <p>
          Avoid including highly sensitive information about other people, especially health,
          financial, and legal details. Only enter information you have a right to share. You can
          edit relationship memory and remove people and their related chats.
        </p>
        <h2>Storage and service providers</h2>
        <p>
          In the local demo, workspace data is stored in this browser. Unsaved drafts are kept in
          this tab’s session storage. Configured production accounts use Supabase for authentication
          and database storage. Anthropic is the default AI provider. Stripe processes payments if
          billing is enabled. Grid does not store card numbers. Hosting is intended for Vercel.
          Actual processing locations, retention terms, subprocessors, and cross-border safeguards
          must be documented by the operator before launch.
        </p>
        <h2>Your controls</h2>
        <p>
          Every plan lets you export your account data as JSON or Markdown. Account deletion cancels
          active subscriptions before hard-deleting your authentication record and cascading
          deletion through your Grid data. Financial records held by a payment processor may remain
          subject to their retention requirements. Provider logs and database backup retention must
          be confirmed before launch. We cannot remove a copy you exported or a message you sent
          yourself.
        </p>
        <h2>Cookies and analytics</h2>
        <p>
          Grid uses essential session cookies for authentication. This MVP contains no analytics,
          advertising cookies, or tracking pixels. Local storage keeps demo workspaces; session
          storage keeps drafts. If analytics is added, update this policy and implement any consent
          mechanism that applies.
        </p>
        <h2>Questions and requests</h2>
        <p>
          Contact <a href="mailto:grid.ai.toronto@gmail.com">grid.ai.toronto@gmail.com</a>. This is a
          placeholder address and must be replaced with a working support address before public
          launch. This draft does not yet identify the legal entity, jurisdiction, lawful bases, or
          all applicable privacy rights.
        </p>
      </main>
      <MarketingFooter />
    </>
  );
}
