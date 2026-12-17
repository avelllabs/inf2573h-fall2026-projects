# Risk analysis

What could go wrong with Grid, who it would hurt, and what we did about it. Built from the
system map (`04-system-map/`), the interviews (`02-research/`), the differentiation audit and
the Grid - Midpoint → Post eval → Grid - Final evaluation (`06-evals/`).

**Likelihood** and **impact** are rated low, medium or high, for Grid as it stands at Final Demo
Day (Grid - Final, live at https://thegrid-ai.vercel.app).

## 1. People in the system

| Who | Part they play | Can they see or change what Grid holds? |
|---|---|---|
| The user | Prepares, talks, writes notes, decides every action | Yes, everything |
| The contact | The person the user meets. Notes about them are stored. | No. Never in the room, never asked. |
| Grid's AI (Claude through the Vercel AI Gateway) | Proposes questions, sorts notes, drafts follow-ups, plays a practice partner | Only what the user sends it |
| Services (Supabase, ElevenLabs, LinkedIn sign-in, Stripe) | Store data, speak, sign in, take payment | Within their own scope |

## 2. Risk register

| # | Risk | Who is hurt | Likelihood | Impact | What we did | Still open |
|---|---|---|---|---|---|---|
| R1 | **Notes about a third party.** The user writes down what a contact said. The contact never agreed. | Contact | High | Medium | Memory is visible, editable and deletable per person. Grid never researches the contact (Interview 2). Export and account deletion. | No way for a contact to ask what is held about them. |
| R2 | **The AI acts in the user's name.** Sending messages or connecting to people without asking. | User, contact | Low | High | Email and LinkedIn only produce drafts. Auto-send, outreach in "your voice" and Discover are off (`PRODUCT` flags, differentiation audit). | Turning a flag back on must stay a deliberate team decision. |
| R3 | **Made-up facts in prep or follow-ups.** The AI invents a detail that the user repeats to the contact. | User's reputation | Medium | High | Evals check that prep and follow-ups only use what the user wrote. Grid - Midpoint had 10 hard failures, Grid - Final has 0 of 59. "Why this?" on every suggested question. | Grid - Final was fixed after seeing the earlier failures. It needs fresh inputs and live-model runs to prove it. |
| R4 | **Mishearing in voice practice.** Speech recognition gets words wrong, like "park designer" for "product designer". | User | High | Low | "Did you mean…?" fixes only change words the user approves. | Accents and noisy rooms are untested. |
| R5 | **The score feels like a judgment of the person.** A low practice score discourages the user. | User | Medium | Medium | The score is rules-based and explained, with each criterion's reason and a quote. Next steps are framed as things to try. A very short session says so. | No user testing of how the score feels yet. |
| R6 | **Networking turns into a numbers game.** Streaks, reach and follower counts push volume over real relationships. | User | Medium | Medium | Removed: reach tiers, follow-up rate slides, weekly challenges, public profiles (audit). | The network map is kept but flagged. Revisit if it becomes decoration. |
| R7 | **Data leaks between accounts.** One user sees another's people or notes. | User, contact | Low | High | Row-level security on all 14 Supabase tables. Composite foreign keys stop cross-user links. A demo session never overrides a real one. Signing up signs out the previous user first. | No external security review. |
| R8 | **Secrets exposed.** API keys reach the browser or the repo. | Team, users | Low | High | Keys live only on the server and in Vercel. `.env` files are never committed; the history was scanned before submission. MCP tokens are stored as SHA-256 hashes. | Key rotation is manual. |
| R9 | **Cold start.** A new user has no people and no history, so Grid has nothing to remember. | User | High | Medium | Onboarding starts with a resume, then offers to bring in LinkedIn connections, then a walk-through to plan a first chat. The demo shows a lived-in account. | Retention past week one is unmeasured. |
| R10 | **Over-reliance.** The user reads Grid's script instead of having a real conversation. | User, contact | Medium | Medium | Prep gives a goal and two questions, not a script. Capture happens before and after, never during the chat (Interview 1). | — |
| R11 | **A third-party service is down or changes.** AI, voice or sign-in stops working. | User | Medium | Low | Without an AI key, Grid runs a clearly labelled sample AI. Without ElevenLabs, it uses the browser's voice. Practice replies have a 20-second timeout. | LinkedIn only shares connection lists with approved partners, so imports rely on the user's own export. |
| R12 | **Evidence is thin.** Two interviews framed the problem. | Team, users | High | Medium | Each finding is labelled as a lead to check, and assumptions are marked in the opportunity analyses. | The pilot needs to test demand and the North Star with real users. |

## 3. Top three to watch

1. **R1, the contact's privacy.** It's the risk built into the product idea. Keep memory visible and editable, never researched.
2. **R3, made-up facts.** Each one costs the user trust with someone they care about. Keep the graders, and add new inputs with every release.
3. **R12, thin evidence.** Everything above rests on two interviews and our own testing.

## 4. What the person always decides

- Who to meet, and what to ask
- What gets saved about anyone, and deleting it
- Whether to send any message, and what it says
- Whether to bring in LinkedIn connections, and which ones
- Whether to accept a "Did you mean…?" fix
- Whether to pay, and when to leave and take their data
