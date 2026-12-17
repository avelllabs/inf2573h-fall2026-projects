# INF2573H Fall 2026: student projects

Final projects from **INF2573H, Designing Human Agency in AI Systems**, a graduate studio at the
University of Toronto's Faculty of Information (Fall 2026), taught by Majid Behboudi and Mazi Javidiani.

Each team built one AI product over twelve weeks, around one rule: people must be able to see,
question and override what the system proposes.

## Projects

Six teams presented on Final Demo Day (December 3, 2026). Each project lives in its own folder with
its own README: what the product is, how to run it, and who built it.

| | Project | What it is | Try it |
| :-- | :-- | :-- | :-- |
| [`team-1`](team-1/) | **FridgePal** | A pixel-art fridge app that helps students and busy people use the food they already have before it's forgotten | Run locally |
| [`team-2`](team-2/) | **Bloom** | A focus app for unfinished ideas: plant one, take one small step at a time, and watch it grow into a garden | Run locally |
| [`team-3`](team-3/) | **SideQuest** | A Toronto events app whose group planner, Sidekick, gets a crew to one night out everyone can afford and get to | [Live demo](https://sidequest-sidekick.onrender.com/) |
| [`team-4`](team-4/) | **The Gathering** | A party game for 3 to 6 friends that turns one shared screen and everyone's phones into a story you solve together | [Live](https://the-gatheringg.vercel.app) |
| [`team-5`](team-5/) | **Forme** | A fitness and nutrition app with an AI coach, where the person has the final say over anything the AI changes | Run locally |
| [`team-6`](team-6/) | **Grid** | A calm notebook for the people you meet through work: prepare for conversations, remember what mattered, follow through | [Live demo](https://thegrid-ai.vercel.app/demo) |

Live links are hosted by the teams and may stop working after the term.

## Run one in a minute

Five of the six run on your laptop **with no keys at all**, on sample or local data. You need
[Node.js](https://nodejs.org) 22.

| Project | Commands | Then open |
| :-- | :-- | :-- |
| FridgePal | `cd team-1/mobile && npm install && npx expo start --web` | the URL Expo prints |
| Bloom | `cd team-2/app && npm install && npm run dev` | http://localhost:3000, then **Try the demo garden** |
| SideQuest | `cd team-3/sketch-2 && node server.js` | http://localhost:3001 |
| Forme | `cd team-5/health-app/mobile && npm ci && npx expo start --web --port 8084` | http://localhost:8084/device-preview.html |
| Grid | `cd team-6 && npm ci && npm run dev` | http://127.0.0.1:3100 |
| The Gathering | Needs a Supabase project; see [`team-4/README.md`](team-4/README.md), or use the live link | |

For the full experience (real AI, accounts, sync), copy each project's `.env.example` and add your own
keys. Each README lists what every variable is for.

## What each team built with

| Project | Stack | AI |
| :-- | :-- | :-- |
| FridgePal | Expo (React Native), Supabase | Google Gemini |
| Bloom | Next.js, Supabase, native SwiftUI app | Google Gemini |
| SideQuest | Plain Node.js (no dependencies), optional Supabase | Anthropic Claude |
| The Gathering | Next.js, Supabase realtime | Cloudflare Workers AI (portraits) |
| Forme | Expo (React Native), Supabase, SwiftUI and Kotlin watch apps | OpenAI |
| Grid | Next.js, Supabase | Anthropic Claude via Vercel AI Gateway |

## What is in each folder

- `README.md`: the project page, written by the team (see [`TEMPLATE-README.md`](TEMPLATE-README.md))
- the working code, with a `.env.example` listing the environment variables it needs (names only)
- `dossier/`: the team's weekly work, assembled

No API keys or other secrets are published here. To run a project you supply your own keys.

## Licence

Code in this repository is released under the [MIT License](LICENSE), unless a project's own folder
says otherwise. Each project remains the work of the team named in its README.
