# Sketch 1

Sketch 0 grown into one full coffee chat, start to finish. Still a probe, not a product. The core is the same as Sketch 0: after the chat, the user's messy notes are sorted under **the questions they wrote before the chat**, with unanswered questions marked (opportunity C, experiment C1 in `synthesis/opportunity-tree-v2.md`). Sketch 1 adds the steps around it, so the whole flow can be tested in one sitting, plus accounts (each user's chats are saved and private) and a team metrics dashboard.

## The flow
| Step | What the user does | Research it comes from |
|---|---|---|
| 1. Before the chat | Who they are meeting (only what they know), what they want to leave with, their own questions | "I didn't really write anything down" (I1); writes own questions first (I2) |
| 2. After the chat | Paste or type messy notes, one thought per line | "they're so messy because you're not focusing on the laptop" (I2) |
| 3. Your notes, sorted | Proposed sort under their questions, "Not answered" marked, move any line, star lines that stood out | "I forget what they told me" (I1), opportunity C |
| 4. Next steps and follow-up | Proposed next steps (action lines from the notes, unanswered questions to ask). Keep, edit, dismiss or add. Thank-you draft to copy or open in their own email. Summary. | "having a next steps would be nice" (I1); "the pain point is staying connected" (I2) |

## Agency choices
- Everything is a **proposal**. The sort, the next steps and the draft can all be changed, dismissed or undone.
- Works **before and after** the chat only. Nothing during it (I1: "I would never really pull out an AI note taker").
- The app **never sends** anything. "Copy" and "Open in my email" hand the draft to the user.
- The app **never looks people up**. Background is what the user types (I2: privacy).
- **Chats are private to the account.** Row level security means a user can only read and change their own chats, even through the API. Users can download all their data or delete their account (which deletes every chat).
- **Analytics count actions, never content.** Events hold numbers and true/false only ("a line was moved", "3 questions"); the database rejects any text. The app tells users this on the chat list.
- No model, and the app never sends anything over the network except to its own database.
- If the user changes their questions or notes after sorting, the sort is proposed again and says so. A thank-you draft written before the change is flagged as out of date, not silently rewritten.

## What is real and what is rules
- **Real:** every step, moving lines, stars, keep/edit/dismiss/undo, own next steps, the draft, copy and email hand-off.
- **Rules, on purpose:** `src/sort.ts` is the same keyword-overlap matcher as Sketch 0. `src/assist.ts` proposes next steps from lines that contain an action verb (send, ask, intro, seek, apply…) and builds the draft from a template. A model would hide whether the *idea* works behind the model's quality.

## Run
```
cd sketch-1
cp .env.example .env.local
npm install
npm run dev
```
**In GitHub Codespaces:** run the same commands, then open the **Ports** tab and click the globe next to port 3000. If sign-up asks you to confirm by email, turn off "Confirm email" in Supabase (the link would point at localhost).

Opens on http://localhost:3000 (that port matches Supabase's default Site URL, so confirmation and password-reset emails link back correctly). Create an account, then "New coffee chat". On an empty chat, "Fill with sample data" loads the sample from `Artifact-1.md` and `interviews/c1-test-kit.md`.

Stack: Vite, React, TypeScript, Tailwind v4, shadcn/ui (radix, nova preset), React Router (hash routes), Supabase (Postgres, Auth).

## Accounts and data (Supabase)
Project: `inf2573-team-6` (region ca-central-1). The schema is in `supabase/migrations/` at the repo root (shared with `mobile/`).

| Table | What it holds | Who can read it |
|---|---|---|
| `chats` | One row per coffee chat: name, role, goal, questions, notes, and the flow state (sort, stars, kept steps, draft) | Only the owner |
| `events` | Usage events with counts only, e.g. `notes_sorted {questions: 4, unanswered: 1}` | Only the owner (and the team, as totals) |
| `team_members` | Emails allowed to see the team dashboard | Nobody directly; checked by the database |

Login is email and password, with sign-up, confirmation email and "forgot password".

**Things to set in the Supabase dashboard:**
- **Add teammates to the dashboard:** SQL editor → `insert into public.team_members (email) values ('teammate@mail.utoronto.ca');` (lowercase).
- **Email sending limits:** the built-in email sender only allows a few emails per hour, which a test session with several participants will hit. Either add your own SMTP server (Authentication → Emails → SMTP), or for class testing turn off "Confirm email" (Authentication → Sign In / Providers → Email).
- **When you deploy:** set Authentication → URL Configuration → Site URL to the deployed address, and add it to Redirect URLs.

## Team metrics (analytics)
Team members see "Team metrics" on their chat list. It shows totals across all users, grouped by the North Star inputs:

| Input | Metrics |
|---|---|
| Usage | sign-ups, users who started a chat, active in the last 7 days, chats, chats per week |
| 1. Prepare | % of chats with a goal, questions per chat |
| 2. Capture and follow through | % of chats sorted, % of questions left unanswered, % of lines users moved (how often the proposed sort was wrong), stars, % of proposed steps kept / dismissed / edited, own steps added, % of chats with a draft, drafts copied or opened in email |
| 3. Continuity | returning contacts (same person, 2+ chats, same user) |

Input 4 (skill progression) is **not** measured: the agency review marked AI-assigned scores red, and experiment G1 has no evidence yet.

The numbers come from the `team_metrics()` database function, which returns totals only and refuses anyone not on `team_members`. Events are logged in `src/lib/track.ts`; adding a new event means adding its name to the check in the `events` table.

## Testing with people
- C1 still runs on step 3 exactly as `interviews/c1-test-kit.md` describes (sample data, "Propose a sort").
- Step 4 lets you watch for D1 (is starting the follow-up the hard part?): do people keep the "Ask in your follow-up" items, and do they rewrite the draft or send it as is?
