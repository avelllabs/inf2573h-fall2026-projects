# Local validation

Validated October 15, 2026, on Windows with Node 24.21.0, Next.js 16.4.1, Webpack, installed Microsoft Edge, and **no Supabase, AI, or Stripe credentials**.

| Check | Result |
| --- | --- |
| `npm run lint` | Pass, no errors or warnings |
| `npm run typecheck` | Pass |
| `npm test` | 18 tests passed across 2 files |
| `npm run build` | Pass; public routes prerendered, app/API routes dynamic |
| `npm run test:e2e` | 6 tests passed: desktop and mobile flows, sparse-note/public-route checks, accessibility/overflow |
| `npm run test:e2e -- --grep signup` | Final focused run: 2 tests passed, including saved follow-up export and draft removal |
| `npm run test:performance` | Pass: mobile production Lighthouse performance 93 |

The final production Lighthouse run at `http://127.0.0.1:3002/` used default mobile simulation and produced:

| Category / metric | Result |
| --- | --- |
| Performance | 93 |
| Accessibility | 100 |
| Best practices | 100 |
| SEO | 100 |
| Largest contentful paint | 2.7 s |
| Cumulative layout shift | 0 |
| Total blocking time | 190 ms |

Reports are saved locally in ignored `.reports/lighthouse.html` and `.reports/lighthouse.json`. The earlier isolated optimized run also scored 93/100/100/100, with TBT 170 ms. These are local lab measurements, not a guarantee of production field performance. The initial concurrent audit scored 86; offscreen layout, prefetching, contrast, heading order, and the site icon were corrected before the isolated passing runs.

## Browser coverage

- Landing → Start free → fresh workspace → onboarding → add person → prep brief.
- First chat has no fabricated callbacks. Debrief produces supported summary/actions and a copy-only follow-up.
- Edited follow-up can be saved, and its exact wording plus full original notes appear in JSON export.
- Person memory updates, manual edits remain exact, and a second prep references the edited context.
- Fewer than three debriefed chats shows the encouraging Progress state.
- Browser-demo export downloads; account deletion removes demo workspace/session drafts and protected routes return to login.
- Sparse notes show a specific request for more detail and preserve the exact input.
- Pricing, privacy, terms, and all three guide pages load with one h1.
- axe checks find no WCAG 2 A/AA or 2.1 AA violations on landing, login, pricing, a guide, dashboard, people, new-chat, Progress, and settings in desktop/mobile viewports.
- Viewport overflow checks pass. Landing, dashboard, and prep screenshots were visually inspected. Browser screenshots and failure traces go to ignored `test-results/`.

## Unit coverage

Strict schemas reject invalid ownership, extra output fields, and out-of-range scores. Tests cover first-chat memory absence, debrief-to-memory-to-second-prep continuity, human edit priority, conservative mock actions, missing evidence, recorded follow-through, malformed-output retry, production failure, development outage fallback, provider schema compatibility, sparse/long notes, origin checks, rate limits, UTC cycle counting, complete Markdown content, and database/product quota-config alignment.

## Not verified with external services

- Supabase migration execution, real magic-link/Google login, concurrent database behavior, and cross-user RLS. `npm run test:rls` is provided for a disposable configured database; it was not executed without credentials.
- Real Anthropic output quality, latency, cost, model access, spend limits, retention, or no-training account/contract settings. Transport/schema behavior is tested with mocked HTTP responses only.
- Stripe Checkout/Portal/webhooks, upgrade/downgrade/cancel, and cancellation-before-Supabase-deletion with an actual Stripe test account.
- Production Supabase export/hard deletion, backup/log retention, physical iOS Safari/Android Chrome, deployment/domain/HTTPS, Search Console, analytics, monitoring, support delivery, and legal review.

See the repository-root `LAUNCH_CHECKLIST.md` for the remaining gates. No external service result is represented as a local test pass.
