# Forme

A mobile fitness and nutrition app with an AI coach, for people who want a weekly movement and meal plan they can actually follow, and the final say over anything the AI changes.

A class prototype from Team 5 (Vibe5), INF2573H Fall 2026. It is not medical advice, it has not been clinically validated, and it was never released to the public app stores. This copy contains no keys and is connected to no backend; you run it with your own services.

## What we built

Fitness apps tend to hand you a fixed plan or let an algorithm quietly rewrite it. Either way it becomes hard to tell what was planned, what the AI changed and what you actually did, so people stop trusting the plan and then stop following it.

Forme has five tabs. *Today* runs one day: the workout and meals, a short check-in and quick records. *Meals* plans the food week with daily targets, meal slots, a 100-recipe library and a shopping list. *ForMe*, the AI coach in the centre, talks through goals and constraints and drafts workout and meal plans. *Train* plans the movement week with routines, a 60-exercise library and live set-by-set sessions. *Me* holds the journal, badges and settings. You can also estimate a meal from a photo, look up foods in the Canadian Nutrient File, scan a barcode, track body measurements and send the coach a voice message or a picture. Apple Watch and Wear OS apps run a workout from the wrist and send the sets back to the phone for review.

A plan, an AI draft, a shopping item and a record of what really happened are separate things, and saving one never creates another.

- **Stays with the person:** whether an AI draft becomes a plan (nothing is saved until *Confirm & save*); what actually happened (a meal or workout counts only when you confirm it); which health details are stored and, separately, whether the coach may use them; analytics and reminders, both off until turned on; deleting conversations and the account.
- **The AI proposes:** workout and meal plan drafts and changes, shown side by side with the original; calories and macros from a photo, as an editable range; a text draft of a voice message; a macro split for your own calorie target; a draft body record from measurements typed in chat.
- **The system carries out:** saving a confirmed plan as a new version while earlier versions stay unchanged; keeping the coach on topic; per-account AI limits; reminders only after opt-in; leaving missing nutrition values and measurements unknown instead of guessing.

It is built with Expo and React Native (TypeScript) for iOS and Android, Supabase for sign-in, a PostgreSQL database with row-level security and server functions, and native SwiftUI and Kotlin watch apps. The OpenAI key lives only on the server.

## How to run it

You need Node.js 22 (22.13 or newer).

1. Install dependencies: `cd health-app/mobile`, then `npm ci`
2. Copy `.env.example` to `health-app/mobile/.env.local` and fill in your own keys (see [Reconnect your own services](#reconnect-your-own-services)). Skip this to try the keyless preview.
3. Start the app: `npx expo start --web --port 8084`
   - **Without keys:** open `http://localhost:8084/device-preview.html`, an interactive phone frame running the real screens on sample data. Nothing is saved and no AI is called.
   - **With your own keys:** open `http://localhost:8084/` to sign up and use the full app.

To run on a phone, build a development client with `npm run android` or `npm run ios`; Expo Go is not enough because the app includes native modules. See [health-app/mobile/README.md](health-app/mobile/README.md).

### Environment variables

Names only; the full commented list is in [.env.example](.env.example).

| Name | What it is for |
| :-- | :-- |
| `EXPO_PUBLIC_SUPABASE_URL` | Your Supabase project address. Goes in `health-app/mobile/.env.local`. |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Your Supabase public client key. Goes in `health-app/mobile/.env.local`. |
| `OPENAI_API_KEY` | OpenAI, for the coach, photo estimates, nutrition and body suggestions, voice and image questions. A Supabase function secret, server only. |
| `PHOTO_MODEL`, `CHAT_IMAGE_MODEL`, `CHAT_TRANSCRIPTION_MODEL` | Optional OpenAI model overrides. Function secrets. |
| `AI_USAGE_PRICE_CATALOG` | Optional price table for AI cost estimates. Function secret. |
| `EXPO_ACCESS_TOKEN` | Optional, only for Expo enhanced push security. Function secret. |
| `GOOGLE_SERVICES_JSON` | Path to your Firebase Android client file, for Android builds and push. Build environment. |
| `FORME_WEAR_KEYSTORE_PATH`, `FORME_WEAR_KEYSTORE_PASSWORD`, `FORME_WEAR_KEY_ALIAS`, `FORME_WEAR_KEY_PASSWORD` | Wear OS release signing. Build environment. |

The two `EXPO_PUBLIC_` values are public connection settings. Never put the OpenAI key, a Supabase secret key or a signing key in the app or in a committed file.

### Reconnect your own services

The full app needs a Supabase project and an OpenAI key. Both are yours to create. Everything that connected this code to the team's accounts was taken out (see [What was removed](#what-was-removed-from-this-copy)), so nothing here can reach the team's backend, AI key or app-store accounts.

| To get back | You need | Steps |
| :-- | :-- | :-- |
| Sign-in, database, plans and records | A Supabase project | 1, 2, 5, 6 |
| AI coach, photo estimates, voice and image questions | An OpenAI API key | 3, 4 |
| Server reminders | An Expo account, Firebase and Apple push credentials | 7 |
| Installable phone and watch builds | An Expo account and your own signing | 8 |

The keyless preview needs none of these.

1. **Create a Supabase project** at supabase.com. The local configuration targets PostgreSQL 17.

2. **Create the database.** Install the Supabase CLI, then from `health-app/backend`:

   ```
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```

   This applies the 30 migrations in `supabase/migrations` in order. Use a new, empty project. The team applied these migrations to its own project one at a time as the app grew, and the test suite replays all of them in an embedded PostgreSQL. A single push to a brand-new hosted project was not rehearsed, so read the output and stop at the first error.

3. **Add your OpenAI key as a server secret.**

   ```
   supabase secrets set OPENAI_API_KEY=<your-key>
   ```

   The functions ask for the models named in their source (`gpt-6-luna` for text and images, `gpt-transcribe` for speech). Your OpenAI account needs access to them. The three optional variables above override the photo and chat-media models. The coach, nutrition and body models are set in source.

4. **Deploy the server functions.** Run this from `health-app/backend` on macOS, Linux or WSL. The functions import shared code from `health-app/shared`, and the Windows CLI did not bundle it for us.

   ```
   for f in coach food-photo food-lookup nutrition-advice body-advice chat-media delete-account product-analytics push-nudges push-test; do
     supabase functions deploy "$f" --use-api
   done
   ```

   Each function does its own authentication, which is why `supabase/config.toml` turns the gateway check off. `demo-push` was a presentation-day tool and can be skipped.

5. **Set up sign-in.** In the Supabase dashboard under Authentication, set the Site URL to `vibe5://sign-in` and add `vibe5://**` and your local web address (for example `http://localhost:8084/**`) to the redirect allow-list. New accounts confirm their email before signing in.

6. **Connect the app.** Put your project URL and publishable key (Supabase dashboard, Project Settings, API) in `health-app/mobile/.env.local` (step 2 of *How to run it*) and restart the app. Sign up at `http://localhost:8084/`.

   The server functions also read `SUPABASE_URL` and the project's secret key. Supabase provides those to deployed functions automatically; do not copy them into the app.

Optional:

7. **Server reminders.** Local reminders work without this step.
   - Link the app to your own Expo project: run `npx eas-cli init` in `health-app/mobile`. Change the bundle identifier and Android package in `app.json` to your own.
   - Add push credentials with `npx eas-cli credentials`: an Apple push key for iOS, and a Firebase project for Android (point `GOOGLE_SERVICES_JSON` at your `google-services.json`).
   - Schedule `push-nudges`. The database creates its own random job secret when the migrations run. In the Supabase dashboard, enable the `pg_cron` and `pg_net` extensions, then run this in the SQL editor with your project reference:

     ```sql
     select cron.schedule('forme-push-nudges', '*/15 * * * *', $$
       select net.http_post(
         url := 'https://<your-project-ref>.supabase.co/functions/v1/push-nudges',
         headers := jsonb_build_object('content-type', 'application/json',
           'x-cron-secret', (select secret from private.push_cron_secret)),
         body := '{}'::jsonb)
     $$);
     ```

     The team ran this job on its own project. This exact statement was not rehearsed on a new project, so check the job's first run in the dashboard. `EXPO_ACCESS_TOKEN` is only needed if you turn on Expo's enhanced push security.

8. **Phone and watch builds.** After step 7's `eas-cli init`, build with `npx eas-cli build` using the profiles in `health-app/mobile/eas.json`. Add your own App Store Connect app ID under `submit.ios-testflight.ios` if you submit to TestFlight. Wear OS release signing uses the four `FORME_WEAR_` variables. The watch apps are described in [health-app/wearables/README.md](health-app/wearables/README.md).

### What was removed from this copy

Nothing below was ever a committed secret. Before publishing, the full Git history was searched for keys and tokens, across every branch and pull request, and none were found. These are the connections to the team's own accounts, taken out so this copy stands alone.

| Removed | How to put your own back |
| :-- | :-- |
| `.env.local` files (Supabase address and client key, OpenAI key) | Steps above. These files were never committed. |
| The team's Supabase project address, replaced by `your-project-ref` in `health-app/tools/demo-push/config.mjs` | Use your own project reference if you run the demo-push tool. |
| Expo account binding in `health-app/mobile/app.json` (`owner`, `extra.eas.projectId`) | Run `npx eas-cli init` in `health-app/mobile`. It creates your project and writes the ID. |
| App Store Connect app ID in `health-app/mobile/eas.json` | Add your own `ascAppId` under `submit.ios-testflight.ios`, or let EAS ask for it. |
| Firebase client file `google-services.json` | Create a Firebase Android app for your package name and place the file in `health-app/mobile/`, or point `GOOGLE_SERVICES_JSON` at it. Never committed. |
| Signing keys and push keys | Create your own through EAS credentials. Never committed. |

### Checks

From `health-app/mobile`:

```
npm test
npm run lint
npm run typecheck
```

The tests need no keys. They cover the plan and nutrition contracts, the database migrations and the server functions with a synthetic AI provider. Start the app once before `npm run typecheck`, because Expo generates the type files it needs on first start.

## Team

- Eddie, the Forme app, backend and AI coach, watch apps, evaluation and test releases
- Jason, positioning and the Gym Buddy local demo
- Maecel, North Star metrics, product strategy and Sketch 0
- Yuehan, strategy and scope trade-offs and the opportunity tree
- Ocean, product vision and the onboarding usability prototype

## Dossier

See [`dossier/`](dossier/) for the strategy brief, opportunity tree, system map, spike and testing logs, eval results, risk analysis and service blueprint. The [dossier index](dossier/README.md) links each one, along with the early sketches and prototypes.

## Third-party material

Food and recipe data come from named public sources, including the Canadian Nutrient File under the Open Government Licence - Canada. Each catalogue's README under [health-app/data/](health-app/data/) lists its sources and licences. Restaurant names remain their owners' trademarks.
