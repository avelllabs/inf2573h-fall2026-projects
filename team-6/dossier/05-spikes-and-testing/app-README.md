# Coffee chat app: mid-fidelity prototype

A working, clickable prototype of the Team 6 coffee chat app (Phases 1 and 2 of `north_star_framework.md`, plus a light slice of Phase 3). It runs in the browser and keeps all data on the device (`localStorage`). The name "Mentra" is a placeholder (`src/lib/brand.ts`); the team has not agreed one.

## Run
```
cd app
npm install
npm run dev
```
Stack: Vite, React, TypeScript, Tailwind v4, shadcn/ui (radix, nova), `motion` for animation, React Router (hash routes).
First launch loads clearly marked **sample data** (Settings → Remove sample data, or Delete everything).

## What is real and what is simulated
- **Real:** all screens, navigation, forms, drag-to-reorder, persistence, delete and export, reminders derived from your data, accessibility basics (labels, focus, `aria-live`, reduced motion).
- **Simulated:** the "assistant". `src/lib/ai.ts` uses simple rules (reword closed questions, templates for question ideas, closing lines, draft emails). `src/lib/sort.ts` is keyword overlap. No network, no model. This keeps the prototype private and predictable and tests the *interaction*, not model quality. Swapping in a model later does not change the screens, because every function returns a proposal.

## Screens
| Screen | Route | What it does |
|---|---|---|
| Today | `/` | Next chat with prep progress, "How did it go?" prompts, open loops, habit counts (hideable), recent people |
| Prepare (5 steps) | `/prepare`, `/chat/:id/prepare` | Who and when, goal, questions, closing, review |
| Pocket card | `/chat/:id/pocket` | Calm, read-only page to glance at before the chat |
| Notes (4 steps) | `/chat/:id/debrief` | Notes, sorted under your questions, next steps, follow-up |
| Chat | `/chat/:id` | Summary of one chat |
| People, person | `/contacts`, `/contacts/:id` | What you wrote about each person, open loops, delete |
| Privacy | `/settings` | What the app does and doesn't do, export, delete |

## Research to feature map
| Evidence | Feature |
|---|---|
| "I didn't really write anything down" (I1); writes own questions then asks AI (I2) | Goal step; questions are typed by the user first; wand rewords a question the user wrote |
| "am I structuring questions properly" (I2) | Per-question reword, with a reason and Accept / Edit / Dismiss, plus undo |
| Not knowing the field's terms, "not wanting to sound like such a noob" (I2) | "Words you're not sure about" shape question ideas |
| "I forget what they told me" (I1); "so messy because you're not focusing on the laptop" (I2) | Notes sorted under the user's own questions; "Not answered" marked (opportunity C, experiment C1) |
| "having a next steps would be nice" (I1) | Next steps proposed from the user's own lines; user confirms each |
| "I think the pain point is staying connected" (I2) | Thank-you draft, check-in reminder, no-reply nudge draft |
| "I didn't know how to end the conversation" (I2) | Closing step: last question, ask to stay in touch, graceful exit |
| "I would never pull out an AI note taker" (I1) | Capture only before and after. Pocket card has no input, timer or notifications |
| "privacy restrictions" on researching people (I2) | App never looks people up. Background is what the user pastes |
| Returning contacts (North Star input 3) | "Last time" briefing: what stood out, what's still open, what you didn't get to ask |

## Agency decisions (from `agency/mentra-agency-review.md`)
- The assistant **proposes** only. Nothing is decided or executed for the user.
- It **never sends** anything. "Open in my email" and "Copy" hand the draft to the user. "I sent it" is self-reported and undoable.
- No scores, no automatic points. The three red items in the review (unsourced insight, skill scores, automatic NSA) are **not built**. Habits are plain counts and can be hidden.
- Insights are the user's own lines. Nothing about the outside world is invented.
- Contact memory holds only what the user typed, is visible, and can be deleted per person or all at once.

## Not built, on purpose
Matching people (opportunity E, out of scope until the team decides), skill progression and NSA (no evidence yet, experiment G1), calendar or LinkedIn connectors (large blast radius), recording or transcription.

## Test before showing people
- Experiment C1: `interviews/c1-test-kit.md` (compare the sorted view to a plain summary).
- Try it end to end: Today → Prepare → Pocket card → Notes → Follow-up.
