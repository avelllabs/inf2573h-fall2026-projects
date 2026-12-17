# Grid

A calm notebook for the people you meet through work: it helps students and early-career professionals prepare for conversations, remember what mattered, follow through, and practise the next one.

This is **Grid - Final**, the current version and our final submission.

**Live:** https://thegrid-ai.vercel.app · **Demo:** https://thegrid-ai.vercel.app/demo · **Final presentation:** https://grid-final-presentation.vercel.app (code in [`presentation/`](presentation/), written report at `/report`)

## What we built

Career centres teach people to network, but the conversation itself (a coffee chat, an informational interview, a meeting with a mentor) is left to them. People freeze, ask generic questions, forget what was said and never follow up. Our interviews pointed at the same gap: the hard parts are before and after the chat, not during it.

Grid covers that loop. Before a chat it builds a short prep brief: one goal and two questions, each with *Why this?*. After the chat it turns rough typed or spoken notes into what was answered, what was promised and what to do next. It drafts a follow-up and keeps a memory of each person. A voice practice partner lets you rehearse an interview or a hard conversation, then scores it on five explained criteria with next steps. New accounts start from a resume, can bring in LinkedIn connections, and get a walk-through.

**Where the human decides.**
- **The person decides:** who to meet, what to ask, what gets saved about anyone (all visible, editable and deletable), whether any message is sent and what it says, which connections come in, and whether a "Did you mean…?" fix is applied.
- **The AI proposes:** prep questions with reasons, a sort of the notes, insights, follow-up drafts, next steps and practice feedback.
- **The AI carries out** only low-risk work the person started: sorting their own notes, saving what they confirm, playing the other side in practice, and scoring with fixed rules.

Grid never sends messages, contacts anyone, or researches the person you're meeting.

## How to run it

1. Install Node 22.13 or later, then run `npm ci`
2. Copy `.env.example` to `.env` and fill in your own keys. Every key is optional: with none, Grid runs locally with browser storage and a clearly labelled sample AI.
3. Run `npm run dev` and open http://127.0.0.1:3100

Other commands: `npm test` (unit tests), `npm run build` then `npm start` (production build), `npm run lint`. A production build keeps demo accounts off unless `ALLOW_PRODUCTION_DEMO=true` is set in `.env`.

### Environment variables

| Name | What it is for |
| :-- | :-- |
| `NEXT_PUBLIC_SITE_URL` | The site's public address, used in links and emails |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase project (accounts and database). Leave empty for local browser storage. |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase server-side admin tasks (seeding). Server only. |
| `AUTH_GOOGLE`, `AUTH_LINKEDIN`, `AUTH_MICROSOFT`, `AUTH_SAML` | Turn on each sign-in option configured in Supabase |
| `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` | The AI provider (Claude through the Vercel AI Gateway). Without a key, the sample AI runs. |
| `AI_FAST_MODEL` | A faster model for practice replies |
| `AI_FALLBACK`, `AI_STRICT` | Whether a failed AI call falls back to the labelled sample AI or shows an error |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_WOMAN`, `ELEVENLABS_VOICE_MAN`, `ELEVENLABS_MODEL` | ElevenLabs voices for practice and spoken answers. Without them, the browser's voice is used. |
| `STRIPE_ENABLED`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY` | Pro subscriptions ($9 a month or $79 a year) through Stripe. Off by default. |
| `SUPPORT_EMAIL` | The contact address shown on the site |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Sends "Try our demo today" emails from a Gmail account |
| `RESEND_API_KEY`, `DEMO_FROM_EMAIL` | Or sends demo emails through Resend |
| `DEMO_TEAM_URL` | Where "Talk to our team" goes (defaults to the support email) |
| `DEMO_EMAIL_PREVIEW` | Shows the demo email preview in production |
| `ALLOW_PRODUCTION_DEMO` | Allows the demo account on a production deploy |
| `STEEP_SEED_EMAIL`, `STEEP_SEED_PASSWORD`, `SEED_ALLOW_REMOTE` | Seeding a test account (local use) |
| `PLAYWRIGHT_EXECUTABLE`, `PLAYWRIGHT_BASE_URL`, `CHROME_PATH`, `AUDIT_URL` | Browser tests and audits |

More detail: `PROJECT.md` (architecture, design system, deploy notes) and `docs/`.

## Team

- Leslie ([leslielee644](https://github.com/leslielee644)), Grid - Midpoint and Grid - Final, the opportunity tree, system map and agency review, the evaluation spec and the evaluation of all three versions, the Supabase, ElevenLabs, LinkedIn and MCP integrations, the live deployment, and all of the midpoint and final decks, including the visuals, video and context
- Madhura ([madhuramj](https://github.com/madhuramj)), the product strategy, the MVP spec and Steep, the full app Grid grew from (privacy controls, exports, pricing and Stripe test mode, guides, tests), the midpoint demo
- Suebin ([suebin-maple](https://github.com/suebin-maple)), the first user interview, the North Star framework, the coffee-chat sketch (sketch-2), Post eval, the version after the first evaluation (explainable recommendations, evidence-based progress, rehearsal, LinkedIn context, recommendation-quality evals, UX/UI pass), the logo
- Ifra ([danishifra](https://github.com/danishifra)), the product strategy, the second interview's opportunity analysis, the first midpoint demo script
- Liam ([mydesignwebst-ship-it](https://github.com/mydesignwebst-ship-it)), the AI, the team repository, the North Star notes, Sketch 0 and Sketch 1 (accounts and team metrics on Supabase), the mobile app for iOS, Android and web (calendar import, follow-up detection, analytics), the midpoint demo

## All versions

| Version | Owner | Site | Presentation | What was made or changed |
|---|---|---|---|---|
| **Grid - Final** (final submission) | Leslie | https://thegrid-ai.vercel.app | https://grid-final-presentation.vercel.app | Built from the final evaluation and team feedback, then extended after Demo Day. Every eval check passes (133 of 133). A voice practice partner that listens, with "Did you mean…?" fixes and a scored results screen. Real LinkedIn and Google sign-in, a LinkedIn connector, and a full new-user flow (resume, connections, walk-through). Starter and Pro plans, a demo by email, Supabase and ElevenLabs. Leslie created the final deck, including the visuals, film and written report. |
| **Post eval** (past version) | Suebin | https://thegrid-ai-post-eval.vercel.app | — | The rewrite after the first evaluation: an explainable recommender with scenario evals, a human layer for rating recommendation quality, evidence-based progress, rehearsal, LinkedIn context, one next-up queue, a UX/UI pass and the "Said and kept" logo. 112 of 133 eval checks. |
| **Grid - Midpoint** (past version) | Leslie | https://thegrid-ai-midpoint.vercel.app | https://grid-midpoint-presentation.vercel.app | Turned the team's Steep prototype into Grid: the rename, a new design system, Home with Grid Insights and the Skills card, people, conversations, practice and Learn. Leslie created the midpoint deck and script, including the visuals. 93 of 133 eval checks. |

Grid - Final is the version in this folder, and the one to run and review. The past versions are kept live, for reference only.

## Dossier

See [`dossier/`](dossier/) for the strategy brief, opportunity tree, system map, spike and testing
logs, eval results, risk analysis and service blueprint.
