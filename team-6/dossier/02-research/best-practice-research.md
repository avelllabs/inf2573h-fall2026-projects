# Steep: positioning, research and what was built

Branch: `feature/crm-reflection` (on top of `codex/steep-mvp`). Scan date: Oct 15, 2026.

## Positioning (decided with the team, Oct 15)
**Steep is home base for your professional relationships.** Not a coffee-chat coach, not a CRM that rates people, not a mentor marketplace (ADPList). The value is higher up: *connecting humans*.

- **Own network first.** You are the connector. Steep helps you keep your circle close, spot who should meet who, make warm double opt-in intros, and celebrate shared moments.
- **Discover later.** An opt-in "people you might click with" layer, matched on onboarding preferences. Shipped as a clearly labelled preview with sample profiles; nobody is shown to anyone until mutual opt-in exists.
- **Audience:** 18–30, professional but fun. Visual reference: Polywork iOS (Mobbin): electric indigo, white cards, colourful badge chips, playful but not childish.
- **Never:** scoring or ranking people, gossip vocabulary, live AI note-takers, auto-sending anything.

## What the market taught us
| Source | Lesson |
|---|---|
| Polywork | Badges for what you do / are open to; personalization from first-run choices; "Shuffle" discovery with Interested / Not right now. |
| Mesh (ex-Clay), Dex | Reminders "at the right time" are the praised feature; setup cost kills personal CRMs ("it won't work unless you do"). |
| Monica | "A CRM, but nobody is a lead." No ranking, no engagement guilt, export is a feature. |
| Folk | Last / next interaction side by side; stage counts. Its lead scores and $ values are the anti-pattern. |
| Final Round AI, Yoodli | Prepare → do → review loop; "re-drill what your last debrief flagged"; one strength + one fix. Its "undetectable" live copilot is what our interviews reject. |
| Duolingo, Finch | Grace ("streak freeze") beats rigid streaks; never penalize a miss; rewards shouldn't become box-ticking. |
| BeReal | Mandatory daily prompts fatigue. Weekly is enough. |
| Shapr, Lunchclub | Stranger-matching businesses died. Value is in relationships people already have. |

## Built in this branch
| Area | What | Where |
|---|---|---|
| Onboarding | 6-step flow: name + stage, goals (≤3), interests, what you can offer, how you like to connect + rhythm + Discover opt-in, summary of how the app will adapt. Skippable. | `components/welcome.tsx` |
| Personalization | Prefs drive weekly challenges, intro ideas, Discover ranking, Home copy. Editable in Settings. | `lib/circle.ts`, `components/settings.tsx` |
| Home hub | Greeting + circle summary, Up next, "Worth a moment" (reflect, thank-you, reconnect, intro ideas), shared-moments feed with filters, weekly challenges with rhythm bars, circle counts, Discover teaser, next steps. | `components/dashboard.tsx` |
| Moments | Win / Intro / Check-in / Event / Helped out, with 1–2 people, optional reflection. Intro composer generates double opt-in drafts (ask, then connect). Undo toasts. | `components/moments.tsx` |
| Reflection loop | "How it went" tab on chats: how it felt *for you*, what went well, one thing to try next, did you make an ask. The "try next" returns on the next prep and new-chat form; Growth shows when you followed through. | `chat-detail.tsx`, `prep-form.tsx`, `growth.tsx` |
| Circle map | Orbit view by recency of the thread (Recently / This season / Drifting / Not yet), interest highlight, list view. | `components/circle-map.tsx` |
| People | Interests, looking for, can help with, per-person reconnect rhythm; shared moments per person; "who should they meet". | `components/people.tsx` |
| Discover (preview) | Swipeable sample profiles ranked by shared interests/offers/styles; Interested → saved privately → add to circle. | `components/discover.tsx` |
| Growth | Stats (moments/30d, circle size, intros connected, follow-up rate), 12-week rhythm with grace, how it felt, what's working, what you're working on, follow-through, quiet milestones. | `components/growth.tsx` |
| Polish | ⌘K command palette, optimistic commands with rollback, toasts with Undo, native `<dialog>` sheets, page/chip/toast micro-motion (off under reduced motion), new visual system (Bricolage Grotesque + DM Sans, indigo + 8 tints). | `command-palette.tsx`, `circle-ui.tsx`, `circle.css` |
| Data | `profiles.prefs`, `people.{interests,looking_for,can_help_with,rhythm_days}`, `chats.reflection`, new `moments` table with RLS, ownership trigger, delete/merge helpers. Demo mode keeps everything in `localStorage`. | `supabase/migrations/202610150007_circle.sql`, `lib/types.ts`, `lib/commands.ts`, `lib/repository.ts` |
| Tests | 10 new unit tests (`tests/circle.test.ts`), new e2e (`tests/e2e/circle.spec.ts`), a11y routes extended. All green: typecheck, lint, 28 unit, 10 e2e (desktop + mobile), production build. | |

## Agency and privacy rules kept
- Reflections rate your experience, never the other person. Recency ("last together 5 weeks ago") is the only "warmth" signal.
- Intros are drafts you copy. Nothing is sent. Double opt-in is built into the flow.
- Discover is sample data until a mutual-opt-in network exists; the UI says so.
- Delete person removes them from every moment; export includes moments and prefs.
- Grace weeks: one quiet week per month never breaks your rhythm.

## Next
1. Real Discover network: opt-in profile, mutual interest only, report/block, no notification on pass.
2. Dark mode (tokens are in place in `circle.css`; `globals.css` still has ~70 literals).
3. Outreach helper: ask templates by goal; practice room (port drills from `mobile/`).
4. Read-only calendar import → "Upcoming" cards (exists in `mobile/`).
5. Weekly digest with quiet hours; year-in-review recap.
6. Name: "Steep" and the leaf/coffee motifs were coffee-era. The new mark is a three-dot cluster; revisit the name once the team agrees (shortlist from Oct 15: Opener, Cadence, Rapport, Brew).
