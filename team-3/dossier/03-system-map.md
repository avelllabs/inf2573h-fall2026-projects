# System map

How SideQuest is built today, drawn from the code in `sketch-2/` and `events/`.

```mermaid
flowchart LR
  subgraph People
    P[Planner]
    C[Crew: join from a link, no account]
  end
  subgraph Phones["Phones (plain JavaScript)"]
    A[App: Discover, map, For you, search, Squads, Sidequests, Profile]
    K[Sidekick call: plan board, captions, private cards, picks, vote]
    L[Shared link pages: form or call]
  end
  subgraph Server["Node.js server on Render"]
    E[Plan engine: next question, readiness, picks]
    R[Live rooms: updates to every phone]
    S[Search and ranking: taste, wants, events and places]
    U[Usage meter: stops at 80% of each free allowance]
  end
  subgraph Services["Services and data"]
    AI[Claude API, with keyword fallback]
    G[Google Places]
    V[ElevenLabs voice, with browser fallback]
    W[WebRTC: phone-to-phone audio]
    DB[(Supabase or local db.json)]
    I[events/ importer: 17 sources, run by hand]
  end
  P --> A --> K
  C --> L --> K
  K <--> R
  R --> E
  A --> S
  E --> AI
  S --> G
  K --> V
  K <--> W
  E --> DB
  I --> DB
  U -. caps .-> G
  U -. caps .-> V
```

## What talks to what

| Part | What it does |
| :-- | :-- |
| App and Sidekick call | Vanilla JavaScript pages served by the Node server. No app install or account is needed to join a plan. |
| Live rooms | Server-sent events keep every phone's plan board in sync. Calls live in memory only. |
| Plan engine | Chooses the next question, decides when there's enough to pick, and checks every pick against each person's limits. |
| Claude API | Understands what people say and writes Sidekick's replies. Without a key, keyword matching takes over. |
| Google Places | Adds places that don't need tickets. Only place IDs are kept. |
| ElevenLabs | Sidekick's natural voice. If it fails or hits its cap, the browser's own voice takes over. |
| WebRTC | Phone-to-phone audio for friends who aren't together. Audio never passes through our server. |
| Supabase or db.json | Accounts, saved events and plans. Analytics hold IDs and numbers only. |
| events/ importer | Pulls listings from 17 public sources, removes duplicates, and uploads them. Run by hand. |

## Never stored

- Location: used live only, for the search circle and the blue dot.
- Voice audio and call transcripts: transcripts are deleted when the call ends.
- Names or search text in analytics.
- Budgets and dealbreakers are used for the plan but never shown with a name or said aloud.
