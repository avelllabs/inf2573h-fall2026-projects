# Bloom

A focus app for busy people with unfinished ideas: plant an idea, take one small step at a time, and watch it grow into a garden until you decide it's finished.

## What we built

**The problem.** People carry lots of "someday" ideas, in their heads, in notes apps or nowhere at all. In our interviews the barrier wasn't a lack of ideas. Big, vague ideas have no obvious first step, and the ideas that aren't urgent quietly get dropped. Streaks and scoreboards make it worse by turning a personal idea into an obligation.

**What Bloom does.** You plant an idea by typing or speaking it. Bloom helps you pick the smallest next step and a reminder time. Every step you finish waters the idea's plant, which grows from seed to bud to bloom. Ideas you leave alone for a week rest and droop, with no guilt messages. Materials (photos, voice memos, PDFs, notes) sit beside each idea, and team gardens let friends grow ideas together. Bloom runs as a web app (Next.js + Supabase) and as a native iPhone app (SwiftUI) with a home-screen widget, both sharing one cloud garden.

**Where the human decides.** The person owns every idea, step, reminder and finish line.

- **The AI proposes:** the next step while you plant, a breakdown into 3–5 small steps, and a reminder time. Every suggestion carries a visible **✦ AI** badge (or **✦ Rules** when the built-in rules stand in for Gemini).
- **The person decides:** nothing is saved until they accept it (Tab, Save or Add step). A breakdown keeps only the steps they tick. Only the person marks an idea as bloomed.
- **The AI carries out:** nothing on its own. It doesn't create, finish or delete anything. Without a Gemini key, Bloom uses keyword rules that work offline.

The control map is in [`dossier/bloom-human-control-boundary.png`](dossier/bloom-human-control-boundary.png).

## Demo videos

- Demo video: presented live in class at Demo Day (not included)
- Promo video: presented live in class at Demo Day (not included)

## How to run it

You need [Node.js](https://nodejs.org) 20 or newer.

1. `cd app && npm install`
2. Copy `.env.example` to `.env.local` and fill in your own keys. **All of them are optional:** with no keys, **Try the demo garden** works and the AI falls back to built-in rules.
3. `npm run dev`, then open http://localhost:3000.

For more to try, see [`app/README.md`](app/README.md). To set up Supabase and Google sign-in, see [`docs/deployment.md`](docs/deployment.md). The native iPhone app is in `native/`: open `native/Bloom.xcodeproj` in Xcode, or follow [`docs/ios-xcode-install.md`](docs/ios-xcode-install.md).

### Environment variables

Web app (`app/.env.example`):

| Name | What it is for | Required? |
|---|---|---|
| `GEMINI_API_KEY` | Real AI step suggestions, breakdowns and reminder picks (Google Gemini). Without it Bloom uses its built-in rules. | Optional |
| `GEMINI_MODEL` | Overrides the Gemini model. | Optional |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL, for Google sign-in and cloud gardens. | Optional for the demo |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase browser-safe publishable key. Never use a secret or service_role key. | Optional for the demo |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` | PostHog project key for analytics. Use the project key, not a personal API key. | Optional |
| `NEXT_PUBLIC_POSTHOG_HOST` | PostHog region host (US or EU). | Optional |
| `AI_EVAL_SECRET` | Server-only. Marks synthetic eval requests so their AI traces include input and output. | Optional |
| `BLOOM_AI_TRACES` | Set to `off` to turn server-side AI traces off. | Optional |

iPhone app (copy `native/Config.example.xcconfig` to `native/Config.xcconfig`):

| Name | What it is for | Required? |
|---|---|---|
| `SUPABASE_HOST` | Your Supabase project host, without `https://`. | Optional (empty = demo garden only) |
| `SUPABASE_KEY` | Supabase publishable key. | Optional (empty = demo garden only) |

## Team

- Kehan: iPhone app (Together team gardens, widget, Pro and Free plan, accessibility), PostHog analytics and the usability study data snapshot, AI evals
- Esther: first prototype, user research themes, opportunity tree, feedback loops, usability test script, AI calibration
- Sijun: user interview, privacy policy, AI calibration labels
- Sylvia: native iPhone app, web app design and garden art, welcome page, Bloom connector (MCP), design review
- Zhinuo: interview script, AI calibration labels

## Dossier

Our weekly work, assembled, is in [`dossier/`](dossier/): strategy brief and pitch, North Star, opportunity tree, system map, human-control boundary, feedback loops, user interviews, usability testing and its PostHog snapshot, AI eval results, design review and Demo Day presentation. [`dossier/README.md`](dossier/README.md) is the index.

## Repository layout

```
app/        Web app (Next.js), with AI evals in app/evals/ and tests in app/tests/
native/     Native iPhone app (SwiftUI) and home-screen widget
supabase/   Database migration and policy tests
docs/       Setup guides (deployment, iPhone, analytics, Claude connector) and design review
dossier/    Strategy, research, testing and presentation work
prototypes/ First clickable prototype (open index.html in a browser)
```

Licensed under the [MIT License](LICENSE).
