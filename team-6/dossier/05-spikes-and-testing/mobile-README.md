# Coffee Chat: iOS and Android app

The sketch-1 flow as a native app (Expo, React Native). It uses the **same Supabase project, login and data** as `sketch-1/`, so a chat started on the web opens on the phone and the other way round. Team metrics count events from both.

## Try it on your phone (5 minutes, no Apple or Google account needed)
1. Install **Expo Go** from the App Store or Google Play.
2. On your computer (Node.js 20.19+):
   ```
   cd mobile
   npm install
   npx expo start
   ```
3. Scan the QR code: with the **Camera** app on iPhone, or from inside **Expo Go** on Android.
   Phone and computer must be on the same Wi-Fi. On a university or other locked-down network, use `npx expo start --tunnel` instead.

**In GitHub Codespaces** (or any cloud machine) your phone can't reach it over Wi-Fi, so always use the tunnel. From the repo root:
```
cd mobile
npm install
npx expo start --tunnel
```
Say **yes** if it asks to install `@expo/ngrok`. Then scan the QR code as above.

`npx expo start --web` runs the same app in a browser.

## Screenshots

One full coffee chat with the built-in sample, then the tabs. All screens are in [`docs/screenshots/`](docs/screenshots/).

**Learn, event prep and keeping in touch:**

<p><img src="docs/screenshots/learn-1-path.jpg" width="240" alt="Learn path"> <img src="docs/screenshots/learn-2-lesson.jpg" width="240" alt="A lesson"> <img src="docs/screenshots/learn-3-done.jpg" width="240" alt="Lesson done"></p>
<p><img src="docs/screenshots/event-1-suggestions.jpg" width="240" alt="Suggested questions"> <img src="docs/screenshots/event-2-keep-in-touch.jpg" width="240" alt="Keep in touch"> <img src="docs/screenshots/progress-career-map.jpg" width="240" alt="Career map"></p>
<p><img src="docs/screenshots/friend-1-talk.jpg" width="240" alt="Practice with a friend"> <img src="docs/screenshots/home-keep-in-touch.jpg" width="240" alt="Keep in touch on Home"> <img src="docs/screenshots/progress-advice-shelf.jpg" width="240" alt="Advice shelf"></p>

**The coffee chat flow:**

<p><img src="docs/screenshots/02-home-empty.jpg" width="240" alt="home-empty"> <img src="docs/screenshots/03-chat-1-prepare-empty.jpg" width="240" alt="chat-1-prepare-empty"> <img src="docs/screenshots/05-chat-2-notes.jpg" width="240" alt="chat-2-notes"></p>
<p><img src="docs/screenshots/06-chat-3-sorted.jpg" width="240" alt="chat-3-sorted"> <img src="docs/screenshots/07-chat-4-next-steps.jpg" width="240" alt="chat-4-next-steps"> <img src="docs/screenshots/09-chat-4-note.jpg" width="240" alt="chat-4-note"></p>
<p><img src="docs/screenshots/10-home-with-chat.jpg" width="240" alt="home-with-chat"> <img src="docs/screenshots/13-person.jpg" width="240" alt="person"> <img src="docs/screenshots/16-progress.jpg" width="240" alt="progress"></p>

<img src="docs/screenshots/18-desktop-home.jpg" width="720" alt="desktop">

## Where it runs: web and phones from one codebase

Everything in this folder ships to three places. Change the code once and it updates everywhere.

| Platform | How people get it | How it updates |
|---|---|---|
| **Web** | A link on Vercel (any browser, phone or laptop) | Automatically on every push to `main` (`vercel.json`) |
| **Android** | An installable APK link from Expo (EAS Build) | Rebuild with `npx eas-cli build -p android --profile preview` |
| **iPhone** | TestFlight (needs the team's Apple Developer account) or Expo Go during development | `npx eas-cli build -p ios --profile production`, then `npx eas-cli submit -p ios` |

All three use the same Supabase backend, so an account works everywhere and a chat started on the phone shows up on the web.

**Web build locally:** `npm run build:web` writes the site to `dist/`.

**First-time phone build setup (once, by one teammate):**
1. Make a free account at expo.dev, then in `mobile/` run `npx eas-cli login` and `npx eas-cli init` (adds the project ID to `app.json`; commit it).
2. Android: `npx eas-cli build -p android --profile preview`. When it finishes, Expo gives a link and QR code; anyone can install the APK from it.
3. iPhone: needs an Apple Developer account ($99/year). `npx eas-cli build -p ios --profile production`, then `npx eas-cli submit -p ios` sends it to TestFlight, where you invite testers by email.

## What's in it
A bottom tab bar on phones (side rail on tablets and desktop web):

| Tab | What it does |
|---|---|
| **Home** | Greeting, your next chat or event with prep progress ("Up next" / "How did it go?"), **＋ Coffee chat** and **＋ Event** buttons, **Keep in touch** (an advice update or check-in that's due), **open loops** (next steps you kept, tick them off), your punch card, and a 2-minute warm-up. The avatar opens **Me**: export, log out, delete account, hide progress, team metrics. |
| **Chats** | Every coffee chat as an index card, with search and filters (Preparing / After the chat / Follow-up). |
| **People** | Your contact book: contact info, email/call buttons, links (LinkedIn, portfolio, articles), your own notes, every chat with them, what's still open and what you didn't get to ask. A chat's person is added automatically when you move past step 1, or you can pick someone. |
| **Learn** | A Duolingo-style **path**: 9 units (reaching out, openers, great questions, listening, your story, asking for help, closing, follow-up, tricky moments), 21 two-minute lessons, 83 exercises in 5 kinds (pick one, spot the weak line, put it in order, fill the gap, write your own and check it against a list). Missed answers come back at the end. XP, a gentle **streak** (one missed day a week is forgiven: a "rain check"), no hearts or lives. Some units end in a **real-world mission** (send an outreach, prep a chat with 5 questions, have a chat, send a thank-you) that ticks itself from your real chats. Also **Practice with a friend** (pick a scenario, a secret card for the friend, a timer, question cards to draw, a debrief, swap roles) and the four quick drills. |
| **Progress** | A café loyalty **punch card**, plain counts, the **advice shelf** (every line you highlighted ★, with who said it), the **career map** (people by the field they work in, and the fields you said you're curious about but haven't met anyone in yet), and "what I noticed". **No scores** (the agency review marked AI-assigned scores red). Can be hidden in Me. |

**In a chat:**
- **One person or an event.** Events (a career fair, an info session) have a name, a date and a target employer; afterwards you add who you talked to and they're filed in People with that employer. There's a career fair sample that matches the midpoint demo.
- **About you** (program, interests, what you're looking for) is saved to your account and used for suggestions and the career map gaps. Edit it in the chat or in Me.
- **✦ Suggest questions.** Suggestions appear as cards you can edit, add or wave off ("Not for me"): the AI proposes, you decide. With the Edge Function set up it asks Claude; otherwise it uses built-in, rule-based tips. Either way it only sends what you typed for this chat and About you, never your notes. See *Question suggestions* below.
- **Keep in touch.** After the thank-you is marked sent, step 4 plans an **advice update** (about 2 weeks later: what you did with their advice) and a **check-in** (about 3 months later), each with a draft to edit, copy or open in email. Due ones show up on Home.
- **Advice from them** on each person's page: the lines you highlighted in your chats with them.

The same app runs on iOS, Android **and the web** (`npx expo start --web`), so this is now the one app to build on. `sketch-1/` stays as the simple C1 research probe.

## The look: café notebook
Cream paper, espresso ink, one tomato-red accent. Fraunces for headings, Work Sans for text. The details carry the idea of a notebook you bring to coffee:

| Detail | Where | Why |
|---|---|---|
| Ruled lines with a red margin | Questions, notes, the thank-you draft | Writing should feel like jotting, not filling in a form |
| A coffee cup that fills | Header of every chat, chat list | Progress through the 4 steps without a progress bar |
| Rubber stamps that thump down (with a haptic) | "Not answered", chat status | Unanswered questions are the key signal of experiment C1 |
| Highlighter | Lines you mark as standing out | They go into the thank-you note |
| Tape on the first card | Each step | Hand-made, not a template |
| Card-stock buttons | Everywhere | They press down into their shadow |
| "File this note under…" sheet | Tap any note after sorting | Moving a note is one thumb tap |

No gradients, no glass, no sparkles, no chat bubbles. The app never talks like a bot: it proposes, the user decides.

## Code
| Path | What |
|---|---|
| `src/app/(tabs)/` | The five tabs: `index` (Home), `chats`, `people`, `practice` (shown as **Learn**), `progress` |
| `src/app/` | Stack screens: `sign-in`, `chat/[id]` (the 4 steps), `person/[id]`, `learn/[lesson]`, `friend`, `practice/[drill]`, `me`, `team` |
| `src/lib/lessons.ts`, `learn.ts` | Learn content (units, lessons, exercises, missions) and progress (XP, streak, missions) from count-only events |
| `src/lib/suggest.ts`, `profile.ts` | Question suggestions (Edge Function, then built-in rules) and About you |
| `src/components/TabBar.tsx` | The bottom bar / side rail |
| `src/lib/practice.ts` | Practice content and rules |
| `src/components/ui.tsx` | Notebook components: `Txt`, `Button`, `Field` (ruled), `Card` (tape), `Stamp`, `Cup`, `Sheet` |
| `src/theme.ts` | Colours and fonts (the web app uses the same values in `sketch-1/src/index.css`) |
| `src/lib/sort.ts`, `assist.ts` | Copied from sketch-1. **Keep in sync** so both apps sort and suggest the same way |
| `src/lib/track.ts` | Same count-only events as the web app |
| `.env` | Supabase URL and publishable key. Public by design; access is enforced by row level security |

Checks: `npx tsc --noEmit` and `npx expo lint`.

## Connections: LinkedIn About, Google Calendar, BCC follow-up

None of these use AI. Each one is opt-in and keeps the app's promise: it never looks people up and never reads what you wrote.

### LinkedIn About (works now, nothing to set up)
On a person's page, **From their LinkedIn** is a box where *you* paste their About section. The app never visits LinkedIn. Acronyms in it (P&L, GTM, OKR…) show up as **words to look up**, and in step 1 of a chat with that person you can tap one to add a question about it.

### Google Calendar, read-only (needs a Google Cloud OAuth client, ~10 minutes)
On Home, **Connect Google Calendar** lists upcoming events that look like coffee chats (coffee-ish words in the title, or exactly one other guest). **Prep** turns one into a chat: the person goes into People (with their email) and the chat gets its date. The app asks Google for titles, times and guests only, can't change your calendar, and keeps the events on the device. Only events you pick are saved.

1. Go to <https://console.cloud.google.com>, create a project (e.g. "Coffee Chat").
2. **APIs & Services → Library**: enable **Google Calendar API**.
3. **Google Auth Platform** (OAuth consent screen): app name + support email; audience **External**, publishing status **Testing**; add each tester's Google account under **Test users** (up to 100); under **Data access** add the scope `https://www.googleapis.com/auth/calendar.events.readonly`.
4. **Clients → Create client**, one per platform, and put each ID in `mobile/.env`:
   - **Web application** → `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. Add the addresses you open the web app on to *Authorized JavaScript origins* **and** *Authorized redirect URIs*: `http://localhost:8081`, your Codespaces address (`https://<codespace-name>-8081.app.github.dev`), your Vercel address. If Google says `redirect_uri_mismatch`, add the exact address it shows.
   - **iOS** (bundle ID `ca.utoronto.inf2573.team6.coffeechat`) → `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`.
   - **Android** (package `ca.utoronto.inf2573.team6.coffeechat` + the SHA-1 of your signing key, e.g. from `npx eas-cli@latest credentials`) → `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`.
5. Restart `npx expo start`. **The web version works right away. On phones, Google sign-in needs a development build** (`npx eas-cli@latest build --profile development`, or `npx expo run:ios` / `run:android`), because Expo Go can't receive Google's redirect.

Sign-in lasts about an hour (no refresh token is kept); after that the card asks to connect again. **Disconnect** revokes it.

### BCC follow-up detection (needs a domain, ~15 minutes)
**Open in my email** now addresses the thank-you to the person and adds a hidden BCC like `followup+3f9a1c2b7d4e@yourdomain.com`. When that email arrives, the chat is marked **Sent ✓ (seen via BCC)**. Only the envelope recipient is passed on: the app never sees the subject, the body or who it went to. Without this set up, users tap **I sent it** instead.

How it flows: your email client → Cloudflare Email Routing → `cloudflare/inbound-email-worker.js` → Supabase Edge Function `inbound-email` (already deployed) → `mark_followup_sent()` in the database.

1. A domain on Cloudflare DNS (any cheap domain works).
2. Pick a long random secret (`openssl rand -hex 32`). In Supabase: **Edge Functions → Secrets → add `INBOUND_SECRET`**. Until it's set, the function rejects everything.
3. In Cloudflare: **Workers & Pages → Create Worker**, paste `cloudflare/inbound-email-worker.js`, and add two variables: `INBOUND_URL = https://xxtqjxkquiutzcrircqi.supabase.co/functions/v1/inbound-email` and `INBOUND_SECRET` (same value, as a secret).
4. **Email → Email Routing** for the domain: enable it, then **Routing rules → Catch-all → Send to a Worker →** your Worker.
5. Set `EXPO_PUBLIC_FOLLOWUP_DOMAIN=yourdomain.com` in `mobile/.env` and restart.
6. Test: draft a thank-you, tap **Open in my email**, send it to yourself. The chat shows **Sent ✓ (seen via BCC)** a few seconds later.

Team metrics now count **follow-ups sent** (North Star input 2), and how many were seen via BCC.

## Question suggestions (AI, optional)
`supabase/functions/suggest-questions` is deployed. It calls Claude (`claude-opus-5-5`, low effort, structured JSON output, refusal fallback on) **only if** the Edge Function secret `ANTHROPIC_API_KEY` is set; until then it answers 503 and the app quietly uses its built-in suggestions instead.

To turn it on: get an API key at console.anthropic.com, then in the Supabase dashboard go to **Edge Functions → Secrets** and add `ANTHROPIC_API_KEY`. No app change or rebuild needed.

- **Sent:** chat or event, event name, employer, the person's name and role, the goal, their pasted About, your About you, and the questions you already have (so it doesn't repeat them). **Never** notes, other chats or People.
- **Shown as suggestions only.** Nothing is added until you tap Add, and you can edit each one first. Events record whether a suggestion was added, edited or dismissed, and whether it came from the AI, so the team can see how often people keep or change them.

## Product analytics (PostHog)
Events also go to the team's PostHog project (US Cloud, key in `.env`) for funnels, retention and trends: <https://us.posthog.com/project/654246>.

- **Same rules as the Supabase events:** the same event names (`chat_created`, `notes_sorted`, `followup_marked_sent`…) with counts and true/false only. Never names, emails, questions or notes.
- **Screen views** are route patterns (`/chat/[id]`), never real IDs.
- **People** are identified by their account's random ID only, and only after sign-in (`personProfiles: 'identified_only'`); sign-out resets it.
- **Off:** tap autocapture (it would record on-screen text) and session replay.
- **`app_env`** is `development` in dev builds and `production` otherwise, so the team can filter its own testing out.
- **Getting in:** `signed_in`, `signed_up` and `sign_in_failed` (true/false flags like `wrong_credentials`, never the email) go to PostHog only, so the team can see if people get stuck at the sign-in screen.
- **App opened / backgrounded** are captured on phones only. On the web they would fire on every switch to another browser tab.
- **Dashboard:** [Coffee Chat app usage](https://us.posthog.com/project/654246/dashboard/2216799): active users, platforms, features, screens, the chat flow, sign-ins, Learn, suggested questions (kept / edited / dismissed), coffee chats vs events, keeping in touch, retention.
- **Users can opt out** in Me → *Share usage stats*.

Code: `src/lib/analytics.ts`; `track()` in `src/lib/track.ts` sends to both. Supabase events still power the in-app team dashboard and Progress.

## Known limits
- **Password reset** emails open the web app (sketch-1) to set the new password, not the phone app.
- **Publishing to the stores** needs EAS builds and developer accounts (Apple $99/year, Google $25 once): `npx eas-cli@latest build`. Expo Go is enough for class testing.
