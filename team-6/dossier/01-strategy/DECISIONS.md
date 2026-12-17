# Grid decisions and assumptions

## Product

- Grid is a new Next.js application in `steep/`. Existing Vite apps, research, and the user's pre-existing staged mockup remain untouched. Root npm commands forward to Grid. No external deployment or account provisioning was performed.
- No-key development uses a clearly labeled, opaque-cookie-gated browser demo. A fresh workspace is empty; an optional sample has three fictional people and simulated Pro access. This is not private cloud authentication. Production demo mode is off unless explicitly enabled for public evaluation.
- Production accounts use Supabase magic links, with Google OAuth available after provider configuration. Onboarding is skippable. No scraping, recording, calendar access, email sending, or social integrations are included.
- A cycle is reserved when a prep is saved; its later debrief consumes no extra cycle. A direct debrief reserves one cycle. Monthly limits reset in UTC. Deleting a chat does not erase usage; deleting the account does. People and chat creation are serialized in Postgres to enforce limits under concurrency.
- `steep/src/lib/entitlements.ts` is the source of pricing and limits. Database enforcement uses generated limit records; `npm run sync:entitlements` writes a migration when limits change. Apply it before deploying the changed config. Export is available on every plan, regardless of caps or downgrade.
- Free memory uses the most recent debrief plus open commitments; Pro includes the full relationship history. Any manually edited memory summary takes priority. Completed action loops are filtered from later prep inputs. A person can be merged into a likely duplicate from the editing flow; matching uses normalized name and company.
- Progress requires three debriefed chats. Private Free accounts see a natural Pro invitation; sample mode previews coaching. Scores are individual practice signals, not grades or assessments of people. A missing observation is shown as “Not enough info.” AI-written prep questions never prove the user asked them.
- Follow-through uses previous action completion records. The mock conservatively leaves question quality and continuity unscored when it cannot support them. An action is a suggested commitment from the notes, and the user controls completion and due dates.
- Reminders are dashboard nudges, not outbound emails, push notifications, scheduled jobs, or calendar reminders. Due hints are not automatically converted into invented deadlines. Date inputs use device time, saved timestamps use UTC, and display uses the user's saved IANA timezone.

## AI and data

- All AI calls stay behind authenticated server routes and a `server-only` import guard. The provider interface is swappable; the live implementation uses Anthropic Messages structured JSON and strict local Zod validation. An adapter removes JSON Schema constraints unsupported by Anthropic while retaining them in Zod. See [Anthropic structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs).
- The configurable default is `claude-sonnet-5-5`. The earlier Sonnet 4.5 default was changed after reviewing [Anthropic's model lifecycle guidance](https://platform.claude.com/docs/en/about-claude/model-deprecations). No live request was made without a user-provided key.
- Malformed output retries once. A development outage falls back to labeled mock mode until server restart. Private production accounts get a clear error and keep their input; they do not silently receive fixtures. Saved chats retain mock provenance.
- Notes under 40 characters or 8 words ask for more. AI uses at most 20,000 characters; full accepted raw notes remain saved, up to the 100,000-character input cap. The UI explains truncation. All strings in prompts are treated as untrusted data, including instructions embedded in notes.
- User input is preserved in session drafts when generation, quota, or provider requests fail. Browser storage can be unavailable; the UI reports persistence failures. Unsaved drafts are local to a tab and are not cloud-synced account records. Reviewed follow-up versions can be saved to the chat and exported.
- Debrief, actions, rolling memory, and reflections save in one transaction. RLS scopes rows to authenticated owners; composite foreign keys prevent cross-owner relationships. Subscription and usage writes are privileged. Data loads/exports paginate beyond Supabase's default result size.
- The limiter is deliberately simple: 20 AI requests per user/hour per running process. A distributed limiter and provider spend cap are required for a scaled launch. The launch checklist leaves those gates open.
- The requested privacy promise (“notes are private and are not used to train AI models”) is shown near capture inputs. The operator must verify provider contracts, account settings, retention, regional processing, and backup behavior before making that promise publicly. Do not paste highly sensitive third-party information.

## Payments and deletion

- Free and Pro pricing is USD: $9/month or $79/year. Stripe Checkout, Customer Portal, signed webhooks, idempotent/ordered subscription updates, and cancellation-before-deletion are implemented behind `STRIPE_ENABLED`.
- The MVP deliberately rejects live Stripe keys/events. Configure and validate test mode first. Accepting real money requires an explicit code/configuration release decision, payment/legal review, and the live launch checks. There is no fake successful upgrade UI.
- Account deletion cancels active subscriptions first, then hard-deletes the Supabase auth user; foreign-key cascades remove account records. Failure to cancel/configure deletion stops the operation and shows an error. Stripe may retain legally required external payment records.
- JSON and Markdown exports contain the complete stored workspace, including profile, people, chats, raw notes, generated content, edits, actions, memory, scores, usage, and subscription records. Unsaved session drafts are distinct from account records.

## Design, engineering, and verification

- The visual direction is warm paper, espresso text, muted terracotta, Lora headings, and DM Sans UI. Fonts are bundled through npm and served using `next/font/local`, so builds do not fetch Google fonts. No heavy image assets are needed.
- Tailwind v4 and shadcn-compatible Radix/Slot Button primitives are configured. React Hook Form validates the prep form; server inputs and all AI outputs use Zod.
- Webpack is used for dev/build because Turbopack exhausted memory on this Windows host. This is an environment choice, not a product dependency.
- The landing page defers offscreen layout and disables speculative public-page prefetching. The measured production Lighthouse result is 93 performance / 100 accessibility / 100 best practices / 100 SEO. Test details and limitations are in `steep/VALIDATION.md`.
- Automated checks cover schemas, evidence rules, retry/fallback, continuity, manual-memory priority, quota config, the main flow, sparse notes, exports/deletion in demo, representative WCAG AA checks, and desktop/mobile overflow. Mobile viewports are emulated Chromium, not physical Safari/Android verification.
- Vercel is the intended deployment target, with `steep` as Root Directory. Set the canonical URL and Supabase callback allowlist for the actual domain. A 180-second AI route limit requires an appropriate hosting plan.
- No analytics or error monitoring is enabled. These are explicit launch tasks, including consent and event configuration if required. Support email links exist but the placeholder must be replaced with a monitored address.
- Privacy and terms are plainly marked drafts. **Human legal review is required before launch.** The operating entity, jurisdiction, retention schedule, processor details, consumer rights, billing/refund terms, and support details remain launch decisions.

## External verification still required

Supabase migration execution and two-user RLS tests, real magic links/OAuth, live-model quality/cost/privacy settings, Stripe test lifecycle and live setup, production data export/deletion, physical mobile tests, domain/HTTPS, Search Console, monitoring, and real support contact. No unavailable service was marked verified.
