# Grid — Project Reference

> A calm notebook for the people you meet through work. Grid helps 18–30 year olds build real
> professional relationships: prepare for conversations, debrief them, remember what mattered,
> practise the skills, and keep the right people close.

**Live:** https://thegrid-ai.vercel.app (alias of the `grid` project on Vercel, team "Leslie Lee")
**Local:** http://127.0.0.1:3100 (`npm run dev` from this folder, or from the repo root)
**Repo:** https://github.com/mydesignwebst-ship-it/INF2573-Team-6 — this app lives in `Final product - Grid/`; earlier prototypes are in `exploration sketches/`. (Development copy: `~/steep/grid`.)

---

## 1. Product overview

### 1.1 The loop

```
Add a person  →  Plan a chat  →  Prep (AI)  →  Have the chat  →  Debrief (AI)
      ↑                                                              ↓
   Discover  ←  Reconnect / Intro  ←  Grid Insights  ←  Reflect → Follow up → Skills
```

Everything the user records (people, chats, moments, reflections, practice) feeds three things:

| Output | What it is | Where it lives |
|---|---|---|
| **Grid Insights** | A blue card on Home that always shows the next best action, built only from the user's own records | `insight-carousel.tsx`, `lib/insights.ts`, `lib/circle.ts` |
| **Ask Grid** | One assistant for the whole app. Routes a question to an intent, retrieves matching records, answers with sources and next actions | `ask-grid.tsx`, `lib/ai/retrieval.ts`, `lib/ai/ask.ts` |
| **Skills** | Points earned for every practice session, debrief, reflection, intro etc. More Skills → more reach on your public profile and sharper insights | `lib/skills.ts`, `skills.tsx` |

### 1.2 Four promises (the principles)

1. **Reflection is about you.** Insights look at your own conversations, never score the people you met.
2. **You always press send.** Intros and follow-ups are drafts in your voice; nothing is sent for you.
3. **You choose what Grid knows.** No inbox, calendar or profile scraping. Only what you record.
4. **Progress that stays.** Skills are earned for good; a quiet week never resets anything.

### 1.3 Skills tiers

| Tier | Skills | Reach | Perk |
|---|---|---|---|
| Starter | 0 | 1× | Profile appears in Discover |
| Connector | 15 | 1.5× | Mutual-interest matches surface first |
| Builder | 40 | 2.5× | Intro suggestions between your people |
| Mentor | 90 | 4× | Shown to people looking for a mentor |
| Luminary | 180 | 6× | Featured in Discover for your interests |

Skills come from nine sources (`lib/skills.ts` → `skillSources`): practice sessions (4 each), skill
areas practised (6), debriefs (3), follow-ups sent (2), reflections (2), intros made (5), moments
recorded (1), people in network (1), learning goals chosen (2). The demo account sits at **85 Skills
· Builder**.

---

## 2. Information architecture

Four sections in the sidebar (desktop) / glass bottom nav with a central **+** button (mobile).

### Home — `/app` (`dashboard.tsx`)
- Welcome header with date, name and tier badge. "Plan a chat" / "Add a moment" buttons (desktop only).
- **Your Skills** card (`skills.tsx` → `SkillsHero`): total, tier, 2.5× reach, coloured source bar with hover tooltip, next-tier progress, three "Earn next" tiles.
- **Grid Insights** carousel (right column, same height as Skills card).
- **Schedule / In motion** (`pipeline.tsx`): lanes for Upcoming, Follow up, In progress, Waiting on a reply, with inline done-checkboxes. Planned chats without a date show as "No date yet".
- **Your network** mini map (`circle-map.tsx` → `NetworkMap`): pinned sidebar on large screens, fills the viewport height under Insights.
- **Recent activity** (`moments.tsx` → `Feed`): underline tabs Everything / Chats / Wins / Intros / Check-ins / Help.
- Empty states carry small flat illustrations (`empty-art.tsx`).

### Engage — `/app/engage` (`engage.tsx`, `board.tsx`, `calendar.tsx`, `journey.tsx`)
- Tabs **Board** (Kanban: To plan → Prepared → Follow up → Closed, neutral grey kind pills) and **Past**; Board/Timeline segmented view.
- `/app/chats/new` (`prep-form.tsx`): Prepare a chat or Debrief without prep. Goal field has **suggestion pills** per conversation type that fill the box but stay editable.
- `/app/chats/[id]` (`chat-detail.tsx`): tabs Prepare ✓ · Practice · Reflect · Follow up.

### Connect — `/app/connect` (`connect.tsx`)
- Tabs **My Connections** (count) / **Discover**.
- My Connections views: **Map** (default) / **List**. `?add=1` opens the List with the add-person form; `?sort=drifting` sorts longest-quiet first.
- **Map** (`circle-map.tsx` → `CircleMap`): d3-force web around "You". Avatar size and distance scale continuously with days since last contact. Idle drift, auto-fit (hands control to you on pan/select, back on clicking yourself/background), no rings/shadows, light-weight labels. Right panel matches the map height, shows 3 connections then "See all N".
- **Discover** (`discover.tsx`): one toolbar — Segmented Suggested/Requests/Saved, search, "Any interest" dropdown — plus lens chips. Mutual connections only.
- Orbit buckets: Recently (≤3 wks) · This season (≤2 mo) · **Off Grid** (>2 mo) · Not yet.

### Learn — `/app/learn` (`grow.tsx`)
- Tabs **Skills** (hero, radar, overview, recommended), **Practice** (7 scenario cards with flat illustrations from `scenario-art.tsx`, practice history), **Growth** (progress stats, working-on chips, Conversation skills charts, career starting points).
- Practice (`practice.tsx`, `lib/practice.ts`): short roleplay, feedback only on the learner's own turns.

### Other routes
- `/` landing (`landing.tsx`): hero, marquee, How it works, Skills (with radar), **AI** section (typed chat demo answering "action items from my last chat with Jordan" with cards), **What we believe**, FAQ, CTA. Header links glide to sections.
- `/login` (`login-form.tsx`): Log in / Create account tabs (button position stable across modes; signup CTA "Get started").
- `/app/people/[id]`, `/app/settings`, `/pricing`, `/privacy`, `/terms`, `/guides/[slug]`.

---

## 3. New-user journey

1. **Create account → Get started** (`login-form.tsx`).
2. **Onboarding** (`welcome.tsx`): name + stage + goals → optional resume → "You are all set" with one **Get started** button. Writes `grid:tour:<id>=pending`.
3. **Home** opens with the normal dashboard, empty states with visuals, and Grid Insights in onboarding mode: *Your next action · 1 of 3* → Add your first connection → Plan a chat with {name} → Ask Grid to help you prep (step dots on the card).
4. **Walk-through** (`tour.tsx`) — action-driven, 8 steps, advances only when the result exists:
   1. Home: click "Add a person" on Insights
   2. Connect: type a name (spotlight on the name field)
   3. Press Save person
   4. "Plan a chat with {name}" CTA
   5. Choose the person (preselected via `?person=`; completes on its own)
   6. Write a goal (spotlight on the goal field and suggestion pills)
   7. Create my prep brief
   8. On the chat page: "Ask Grid for me" fires a real question → done (page dimmed around Ask Grid; Finish also closes the panel).
   Card placement: a dragged position from Edit page wins, unless it would sit on the spotlight (decided once per step, so the card never hops). Otherwise desktop: over the left sidebar, level with where the control was first found; phone: top of the screen (bottom if the control is up there); Ask/Done steps: beside the Ask Grid panel. Steps cross-fade; clicking a button inside the spotlight (or a card CTA) fades the card and ring out immediately so nothing trails a moving control. Typing steps (`field: true`) stay up. Every step starts scrolled to the top. Progress is saved per step (`grid:tour:<id>=step:N`), resumes on reload, Skip/× exits.

Returning demo users get the seeded workspace (`lib/seed.ts` → `demoWorkspace`); a top-up in `workspace.tsx` back-fills newer seed fields (practice sessions, scores, moments) without touching user edits.

---

## 4. Architecture

### 4.1 Stack
- **Next.js 16** (App Router, Webpack builds), **React 19**, **TypeScript**, **Tailwind v4**, `motion/react`, `lucide-react`, `d3-force`, React Hook Form + Zod, Supabase (optional), Stripe (optional, off by default), Anthropic Messages API (optional; mock mode without a key).
- Fonts bundled via `@fontsource` (Figtree for UI).

### 4.2 Folder map

```
src/
  app/
    layout.tsx            root: metadata, viewport, fonts, <DesignOverrides/>, dev-only <DesignMode/>
    page.tsx              landing
    login/                login page
    app/                  authenticated shell: page (Home), engage, connect, learn, chats/, people/, settings
    api/
      auth, workspace, account, billing, webhooks/stripe
      ai/ {ask, prep, debrief, memory, practice, resume, score}
      dev/design          dev-only: writes published Edit-page overrides to JSON
    theme.css             tokens (light/dark), tints, utilities
  components/             feature components (see §2) + ui/{button,kit,charts}
  lib/
    types.ts              Zod schemas + TS types: Workspace, Person, Chat, Moment, PracticeSession, Scores…
    commands.ts           every write is a typed command (person, chat, moment, practice, learning, dismiss…)
    repository.ts         Supabase persistence (when configured)
    circle.ts             orbits, lastTogether, intro ideas, reconnects, weekly challenges, discover samples
    insights.ts           Grid Insights templating + ranking
    skills.ts             TIERS, skillSources, skillSummary
    learning.ts           SKILLS catalogue, recommendSkills, learningProgress, opportunitiesFor
    practice.ts           SCENARIOS, mock coach
    seed.ts               demo workspace (10 people, 5 chats, 14 moments, 3 practice sessions, scores)
    ai/ {provider, ask, retrieval, prompts/}
    design-apply.ts       shared painter for Edit-page overrides
    design-overrides.json published overrides applied in production
    entitlements.ts, env.ts, storage.ts, photos.ts, utils.ts, export.ts, resume.ts, security.ts, stripe.ts
tests/                    vitest unit tests + e2e/ Playwright (desktop + iPhone 13)
scripts/                  seed, verify-rls, sync-entitlements, lighthouse
```

### 4.3 Data model (local or Supabase)

`Workspace = { profile, people, chats, action_items, person_memory, chat_scores, subscription, chat_usage?, moments?, practice_sessions? }`

- **Person**: name, role, company, met, looking_for, can_help_with, notes, interests[], rhythm_days.
- **Chat**: person_id, goal, kind, duration, scheduled_at, status (`prepped|debriefed`), prep_json, debrief_json, notes_raw, reflection, follow_up_sent.
- **Moment**: kind (`win|intro|check_in|event|help`), person_ids[], title, note, happened_at, intro_status, reflection.
- **PracticeSession**: scenario_id, turns[], feedback, status.
- **ChatScore**: four skills — Finding your focus (`goal_clarity`), Following your curiosity (`question_quality`), Closing the loop (`follow_through`), Keeping the thread (`continuity`) — each `score 1–5 | null` with rationale, evidence, tip.
- **Profile**: name, prefs (stage, goals, interests…), onboarded, learning {goals, saved}, dismissed, plan.

### 4.4 State and persistence
- `components/workspace.tsx` — `WorkspaceProvider`: loads `/api/workspace`; in demo mode uses localStorage (`grid:workspace:<id>`), seeds from `demoWorkspace` when `grid:sample=yes`. All writes go through `command({action, payload})`.
- Drafts for forms live in session storage (`useDraft`).
- Auth: prototype mode (`demoAllowed`) uses an opaque HttpOnly cookie; real accounts use Supabase `getUser()` + RLS.

### 4.5 AI
- `lib/ai/provider.ts`: swappable interface, `AnthropicProvider` (JSON-schema output, Zod-validated, one retry) and `MockProvider`. Four capabilities: prep, debrief, memory, score; plus ask and practice.
- Without `AI_API_KEY`, everything runs in deterministic, clearly-labelled mock mode.
- Scoring only uses exact evidence from the user's notes or returns "Not enough info". Follow-through is computed from previous action completion only.
- 20 AI requests/user/hour in-process limiter; first 20k chars of notes used.

### 4.6 Design system
- Tokens in `theme.css`: `--bg --surface --surface-2 --card --line --fg --muted --accent --accent-strong --accent-soft --brand --brand-fg` with full dark set. Tints (`.tint-indigo` … `.tint-yellow`) expose `--t`/`--tb`.
- `ui/kit.tsx`: Tabs (md edge-to-edge rule / sm contained), Segmented, Chip, Face/Faces, IconTile, EmptyState (`visual` prop), Sheet, Status, Reveal, AnimatedTitle, SectionHead, PageHeader, Skeleton, toasts.
- `ui/button.tsx`: primary / secondary / outline / ghost / danger / dark, all with hover states. No `hover:underline` anywhere — links shift colour instead.
- Motion respects `prefers-reduced-motion` everywhere.

### 4.7 Edit page (design mode) and publishing
- **Dev only**: `design-mode.tsx` adds an "Edit page" button. Click any element to change text, colours (stored separately for light and dark), type, spacing, radius, position, order, or hide it. Saved per page in localStorage (`grid:design:v3:<path>`), plus site palettes (`grid:design:theme`, `grid:design:theme:dark`).
- **Publish to code** (bottom of the panel) POSTs everything to `/api/dev/design`, which writes `src/lib/design-overrides.json`.
- **Production**: `design-overrides.tsx` reads that JSON and paints it on every page using the same `design-apply.ts` code; the editor itself never ships.
- Caveat: overrides are keyed to DOM structure; if a page's layout changes, re-do that page's edits and publish again.
- Painting rules (`design-apply.ts`): applied in a layout effect before the route is shown; styles are written only when they differ; `transform` is only owned when an override actually moves/rotates/scales the element (so `motion` hover/tap/entrance animations are left alone); moves under 3px are treated as drag noise; **pixel moves apply on desktop only (≥1024px)** — on phones elements stay where the responsive layout puts them. Re-paints on resize.
- The bundle also carries `tour` placements (per step, desktop/phone) for walk-through cards.

---

## 5. Development

```sh
cd "Final product - Grid"
npm ci
npm run dev          # http://127.0.0.1:3100
npm run lint         # eslint
npm run typecheck    # tsc
npm test             # vitest
npm run test:e2e     # playwright (desktop + iPhone 13)
npm run build        # production build (webpack)
```

Demo login in dev/preview: Create account with any email; or Log in with any email to get the seeded workspace (Leslie, 10 people). No `.env` required.

Environment (`.env.example`): `NEXT_PUBLIC_SITE_URL`, Supabase keys (optional), `AI_API_KEY`/`AI_MODEL`/`AI_BASE_URL` (optional), `ALLOW_PRODUCTION_DEMO` (set `true` on Vercel so the prototype login works in production), Stripe (off).

### Deploy
```sh
# from the app folder, linked to Vercel project "grid" (team portfolio-case-study)
npx vercel deploy --prod
```
The Edit page button is excluded from production automatically (`NODE_ENV === 'development'` gate). Publish your Edit-page changes to code first if you want them live.

### Verifying UI
Headless Playwright scripts were used throughout to screenshot flows (`/tmp/grid-shots/*.mjs` on this machine). The e2e suite covers the core loop, memory priority, export/delete, route protection, overflow and axe WCAG AA on nine screens.

---

## 6. Notable implementation details

- **Map fitting**: `BOUND`/`EXTENT` keep every node inside the frame; auto-fit measures the real node bounding box and only re-frames when it changes materially (>8% zoom / >24px centre), so idle drift never "breathes".
- **Viewport**: `layout.tsx` exports `viewport` explicitly (production builds had been shipping without the meta tag → zoomed-out phones).
- **Insights height** follows the Skills card; Insights slide for follow-up rate uses a bold rising arrow.
- **Mobile nav**: frosted glass pill; **+** opens a sheet with every add action (person, chat, debrief, win, intro, check-in, help).
- **Dark mode**: brand blue used for solid blue surfaces (Insights card, "You" node) so they stay dark-safe; Edit-page borders without a colour fall back to `--line-strong` in dark.
- **Off Grid** replaces the word "Drifting" in all user-facing copy; internal keys unchanged.
- **Plan a chat**: `?person=` always preselects that person, applied after any stored session draft is restored (`useDraft` exposes `loaded`). Goal suggestions: five per conversation type, text-only chips that wrap on narrow screens.
- **Ask Grid entry points**: desktop — floating launcher bottom-right (`AskGridLauncher`, `lg:flex`); phone — **✦ Grid AI** button in the top header beside search (`AskGridHeaderButton`). The walk-through targets whichever is laid out.
- **Mobile keyboard** (`mobile-keyboard.tsx`, touch devices only): Done/Enter on single-line fields closes the keyboard instead of submitting; scrolling dismisses it; forms that should send on Enter (log in, Ask Grid, Practice) opt in with `data-enter-submits`.
- **Responsive guards**: landing `<main>` is `overflow-x-clip`; `Status` pills are single-line and truncate; the people list hides the recency column below `sm`. Every app route measures `scrollWidth === viewport` at 390px (checked with Playwright on iPhone 13).
- **Landing hero**: Log in (secondary) first, Create an account (primary) second.

---

## 7. Known gaps / launch notes

- Supabase, Stripe and live Anthropic calls have not been exercised in this environment; mock mode is used locally and in the demo deployment.
- Career opportunities are evergreen starting points (`live: false`), not a live feed.
- Rate limiting is per-process; replace before scaled deployment.
- Edit-page overrides are structural; large layout changes require republishing. Some published selectors no longer resolve (stale moves from earlier layouts); harmless, but a fresh Edit-page pass + Publish would clean them.
- Three unit tests in `tests/circle.test.ts` and `tests/grow.test.ts` assert old seed expectations (orbit bucket, seeded practice sessions, "Priya Shah" drifting) and need updating to the current seed.
- See `../DECISIONS.md`, `../LAUNCH_CHECKLIST.md` and `VALIDATION.md` for the authoritative product, privacy and launch decisions.
