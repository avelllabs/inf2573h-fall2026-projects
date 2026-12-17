# FridgePal

A cozy, pixel-art fridge app that helps busy people and students see what food they already have and use it before it's forgotten.

## What we built

Food rarely goes bad because nobody wanted it. It gets pushed to the back of the fridge and forgotten. FridgePal keeps a live picture of your fridge, shows which food needs using soon, and suggests recipes that use it up. You add groceries by scanning a receipt or a photo of your haul, or by typing them in. Streaks, XP, badges and Sprout, the app's companion, give you a reason to keep it up. Reminders, home-screen widgets and a Live Activity bring food that's due to you, so you don't have to open the app. Households can share one fridge, and four themes let you change the look. The app is free, and it's paid for by sponsored recipes from grocery stores that only appear when they match food you already have.

The AI is Gemini, called from a Supabase Edge Function. It proposes, and the person decides:

- **The AI proposes:** it reads receipts and grocery photos into a list of items, each with a category, where to store it and a use-by estimate. It also suggests recipes built around food that's due soon.
- **The person decides:** every scanned item is reviewed before it goes in the fridge. Names, dates and categories can be fixed, and items can be added or removed. Only the person marks food as used or tossed, and they choose which recipes to cook.
- **The app carries out:** it turns the reviewed list into fridge items, schedules reminders as food nears its date, and refreshes recipe ideas when new food becomes urgent. Nothing is marked used or thrown out without a tap.

Built with Expo (React Native) and Supabase, with Gemini for scanning and recipes and PostHog for analytics. The app is in `mobile/`, and the database, Edge Functions and scan evals are in `supabase/`.

## How to run it

You need Node.js (LTS) and, for iPhone builds, a Mac with Xcode.

1. Install dependencies: `cd mobile && npm install`
2. Copy `mobile/.env.example` to `mobile/.env` and fill in your own keys. Without keys, the app runs on local data only.
3. Build and open the app in the iOS Simulator with Xcode: `npx expo run:ios` (add `--device` to run it on a plugged-in iPhone). FridgePal uses custom native modules (widgets and a Live Activity), so it needs this development build rather than Expo Go.

For a quick look in a browser instead, run `npx expo start --web`.

To run your own backend, link a Supabase project and apply the migrations with `supabase db push`. Deploy the functions with `supabase functions deploy`. Copy `supabase/functions/.env.example` to `supabase/functions/.env`, fill it in, and load it with `supabase secrets set --env-file supabase/functions/.env`.

### Environment variables

App (`mobile/.env`):

| Name | What it is for |
| :-- | :-- |
| `EXPO_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_KEY` | Supabase publishable key. Never use the secret or service-role key here |
| `EXPO_PUBLIC_POSTHOG_KEY` | PostHog project token, for analytics |
| `EXPO_PUBLIC_POSTHOG_HOST` | PostHog host, US or EU |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | Optional. Push notifications in an EAS build |

Edge Functions (`supabase/functions/.env`, loaded as Supabase secrets):

| Name | What it is for |
| :-- | :-- |
| `GEMINI_API_KEY` | Gemini, which reads receipts and photos and writes recipes |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Optional. Choose which Gemini models to use |
| `RESEND_API_KEY` | Resend, for welcome, recap and other emails |
| `EXPO_ACCESS_TOKEN` | Expo push notifications |
| `POSTHOG_API_KEY`, `POSTHOG_HOST` | Server-side analytics and AI call traces |
| `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`, `LANGSMITH_ENDPOINT`, `LANGSMITH_WORKSPACE_ID` | Optional. LangSmith tracing of AI calls |

Supabase sets `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` and `SB_REGION` for deployed functions automatically.

## Team

- Junaid: Supabase backend, AI receipt and photo scanning, recipes, rewards and achievements, emails and notifications, scan evals
- David: opportunity tree, V0 scope, decision log and meeting notes, on-device receipt reading, smart reminders, shared fridges
- Lala: first pixel prototype and food sprites, the four app themes, nudges and home-screen widgets, TestFlight builds, shopping mode at grocery stores
- Jackie: Figma Make prototype, onboarding questions and theme picker
- James: usability test guide and notes, store-sponsored recipes, README

## Dossier

See [`dossier/`](dossier/) for our week-by-week changelog and an index of the strategy brief, interview synthesis, opportunity tree, decision log, control map, meeting notes, scan evals and product specs.
