# SideQuest

A Toronto events app for students and young professionals. Its group planner, Sidekick, gets a crew from "we should do something" to one night out that everyone can afford and get to.

**Live demo:** https://sidequest-sidekick.onrender.com/ (opens straight into the demo)

## What we built

Plans with friends die in the group chat. One person ends up doing all the work, nobody says their budget out loud, and the small events that make Toronto feel like yours are scattered across Instagram, Eventbrite, DICE and Meetup. SideQuest brings 3,528 real Toronto listings from 17 sources into one app, with a map, search and a For you feed.

Sidekick is the planner. One person shares a link in the group chat. Friends join by voice, text or a short form, with no app or account. Sidekick asks one question at a time, always the one that rules out the most listings, and fills in a shared plan board. Budgets and dealbreakers are collected privately. When no answer left would change the result, it shows two picks with the reasons each one fits.

**Where the human decides**

- **Sidekick proposes:** the next question, and two picks with their reasons.
- **Sidekick carries out:** searching listings and places, recording answers on the board, and checking each pick against everyone's budget, travel time and dealbreakers.
- **People decide:** the crew votes and the planner locks the plan. Sidekick never books, buys or pays. Private answers are never shown with a name, location is used live and never stored, and call transcripts are deleted when the call ends.

**What we learned.** We tested Sidekick with 18 people; 17 finished. 13 of 17 were comfortable sharing their budget and dealbreakers, and 7 of 17 picked planning with Sidekick as the part they'd use most. With the friendlier voice, 78% of first-call picks were accepted, against 63% with the concierge, but only 10 of 17 kept the Friend voice (p = 0.63), so that could be chance. In a stress test with 16 synthetic personas, 62 of 84 picks broke someone's limit, mostly limits Sidekick can't be told yet, like a per-person travel time or step-free access. That's the next thing to build. The results are in [`dossier/usability-testing/`](dossier/usability-testing/).

## How to run it

1. Install Node.js 22. There are no npm dependencies, so there is nothing else to install.
2. `cd sketch-2`, then copy `.env.example` to `.env` and fill in your own keys. Every key is optional: without them the app keeps its data in a local `data/db.json` file, and without an Anthropic key it uses Claude Code if it's installed and signed in, and otherwise keyword matching.

   > **Can't see `.env.example`?** Files whose names start with a dot are hidden by default. On a Mac, press **Cmd + Shift + .** in Finder to show them. On Windows, turn on **View → Show → Hidden items** in File Explorer. There's one in each of `sketch-0/`, `sketch-1/`, `sketch-2/` and `events/`, with variable names only and no values.
3. Run `node server.js` and open http://localhost:3001
4. **Optional: the earlier versions.** `cd sketch-0 && node server.js` or `cd sketch-1 && node server.js`, then open http://localhost:3000. Run one at a time, since both use port 3000. Each has its own README.

Keep `events/` beside `sketch-2/`: it holds the importer and the listings the app reads.

### The event listings are a snapshot

The app reads 3,528 Toronto listings imported on November 26, 2026 (`events/data/events.json`) and hides events that have passed, so it gets emptier over time: about 900 listings are still upcoming on January 1, 2027, and almost none by March. The server prints a warning when the import is more than a week old.

To load fresh listings, run the importer: `cd events && node run.js`. The first run takes 2 to 3 hours. Eventbrite blocks cloud servers, so run it from your own computer. Sources that need a key use the names in `events/.env.example`. See `events/README.md` for options.

### Tests

Run `node sketch-2/test/run.js --quick` from this folder for the fast tests. The browser tests also need Playwright: run `npm install playwright` and `npx playwright install chromium` in this folder first.

### Environment variables

The main ones are below. `sketch-2/.env.example` lists every variable, including the spending caps.

| Name | What it is for |
| :-- | :-- |
| `ANTHROPIC_API_KEY` | Claude API: Sidekick's understanding and replies, and search matching. Without it, keyword matching |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Optional Supabase database instead of the local `data/db.json` |
| `GOOGLE_MAPS_API_KEY` | Google Places (New): places that don't need tickets, like bars, karaoke and galleries. Stops at 80% of the free monthly allowance |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_FRIEND`, `ELEVENLABS_AGENT_CONCIERGE` | Sidekick's natural voice (ElevenLabs agents and text to speech). Without them, the browser's own voice |
| `SIDEKICK_TURN_URL`, `SIDEKICK_TURN_USER`, `SIDEKICK_TURN_PASS` | Optional TURN relay for in-app audio on mobile networks |
| `SIDEKICK_STUDY_KEY` | Password for the usability study's results page |
| `TICKETMASTER_API_KEY` | Optional, used only by the event importer in `events/` |

## Team

- Asia Apostol, product design
- Taylor Fergusson, developer and system architecture
- Kim Do, visual and art direction
- Amy Cui, full-stack developer
- Nermin Ghabiel, business strategy and research
- Yiheng (Mary) Liu, business strategy and research

## Dossier

See [`dossier/`](dossier/) for the weekly summary, how the product changed from wireframe to Sidekick, the system map, spike log, usability testing, testing log, risk analysis, strategy brief, interviews, research and eval results.

## Third-party content

The MIT licence covers our code and writing only. These belong to their owners and aren't covered by it:

- **Event listings** in `events/`, `sketch-1/` and `sketch-2/evals/` were imported from public listings (Eventbrite, DICE, Meetup, Luma, Ticketmaster, City of Toronto and others). They belong to their organizers.
- **Photos** in `sketch-2/public/assets/photos/` and `sketch-2/public/img/demo/` were sourced from Google Images for this class prototype.
- **The screenshot** `sketch-2/reference/Screenshot 2026-11-26 at 2.34.32 PM.png` was taken from Eventbrite's website.
