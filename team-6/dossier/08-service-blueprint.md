# Service blueprint

How Grid works for one person getting ready for a conversation, from first visit to the next chat.
Each stage shows what the person does, what they see, what happens behind the screen and which
systems support it. The **line of interaction** separates the person from Grid. The **line of
visibility** separates what they see from what runs behind it.

Built from the final product (Grid - Final and the post-Demo-Day changes), the system map
(`04-system-map/`) and the opportunity tree (`03-opportunity-tree/`).

## Blueprint

| | 1. Discover | 2. Sign up | 3. Onboard | 4. Prepare | 5. Talk | 6. Debrief | 7. Follow up | 8. Practise | 9. Come back |
|---|---|---|---|---|---|---|---|---|---|
| **Evidence** (what they see) | Landing page, demo email | Sign-in page | Resume step, LinkedIn dialog, walk-through cards | Prep brief: a goal, two questions, "Why this?" | Nothing from Grid | Notes page, sorted under their questions | Follow-up draft, My actions | Practice partner, results screen with a score | Home: Grid Insights, This week, Your skills |
| **Person's actions** | Reads; tries the demo | Continues with LinkedIn, Google or email | Uploads a resume; picks connections to add; follows the walk-through | Picks a person and a goal; edits the questions | Has the conversation | Types or speaks rough notes | Edits and sends the follow-up themselves | Rehearses out loud; accepts or rejects "Did you mean…?" | Opens the next suggested action |
| *Line of interaction* | | | | | | | | | |
| **Grid, on screen** | "Try our demo today" form; demo opens in one click | Tells an existing email to log in | Proposes a plan from the resume; shows the next walk-through step beside its target | Drafts questions from the person's goal and the contact's memory | — | Proposes a sort, insights and next steps | Drafts a message; lists next steps to tick off | Plays the other side and adapts; scores five criteria with reasons | Suggests one next action at a time |
| *Line of visibility* | | | | | | | | | |
| **Grid, behind the screen** | Seeds the demo workspace (Alex, Pro); sends the demo email | Creates the account; signs out any earlier session | Saves profile, plan and prefs; queues the walk-through | Calls the AI with only the user's own notes; checks the output | — | Stores notes and memory per person | Saves actions and due dates | Calls a fast AI model; ElevenLabs voice; rules-based scoring | Recommendation policy uses only rhythms the user set |
| **Support systems** | Vercel, Gmail or Resend | Supabase Auth (LinkedIn, Google, email) | Supabase Postgres; LinkedIn MCP connector or `Connections.csv` | Claude via the Vercel AI Gateway | — | Supabase (row-level security) | Supabase | AI Gateway, ElevenLabs, browser speech recognition | Supabase; Stripe for Pro |

## Where the person stays in control

| Stage | Decision that stays with the person |
|---|---|
| Onboard | Which connections to bring in; skipping the resume |
| Prepare | Which questions to keep, edit or replace |
| Talk | Everything. Grid isn't in the room. |
| Debrief | What gets saved about the contact; editing or deleting memory |
| Follow up | Whether to send, and what it says. Grid never sends. |
| Practise | Whether a "Did you mean…?" fix is applied |
| Come back | Whether to act on a suggestion or dismiss it |

## Fail points and fallbacks

| Stage | Fail point | Fallback |
|---|---|---|
| Discover | Demo email can't be delivered | The demo opens straight from the form |
| Sign up | Supabase can't start a session (email limit) | A fresh workspace opens, so onboarding still runs |
| Onboard | LinkedIn won't share connections | Upload the `Connections.csv` export |
| Prepare | No AI key or the AI is slow | Clearly labelled sample AI |
| Practise | Speech recogniser mishears | "Did you mean…?" with the person's approval |
| Practise | No ElevenLabs key | The browser's own voice |
| Come back | Free plan limit reached (3 cycles, 5 people) | Settings › Plan shows usage and Pro ($9 a month or $79 a year) |

## Plans

| | Starter | Pro |
|---|---|---|
| Price | $0 | $9 a month, or $79 a year |
| Prep and debrief cycles | 3 a month | Unlimited |
| People | 5 | Unlimited |
| Memory | Recent context | Full relationship memory |
| Extras | Prep briefs, follow-up drafts, export | Progress coaching, follow-up reminders, JSON and Markdown export |
