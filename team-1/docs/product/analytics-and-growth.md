# FridgePal: Analytics & Growth

How we measure FridgePal and how we bring people in and keep them using it. The launch strategy is app-first: every channel points straight to the App Store download, with no landing page in between.

## North Star

**Items rescued per week**: food used before it went off. Supporting numbers are dollars kept (estimated at $4 per item), recipes cooked and the weekly streak.

## Analytics

Two sources work together:

- **PostHog** (in the app) for behaviour: what people tap and how flows convert.
- **Supabase** (our database) for the funnel and email history.

**Events we track in PostHog**

| Area | Events |
| --- | --- |
| Onboarding | `onboarding_completed` |
| Scanning | `scan_completed` (with `detected_as`: receipt or photo), `scan_confirmed`, `scan_failed`, `scan_switched` ("wrong guess?" used), `scan_corrected` (renamed / retyped / added / removed counts per scan) |
| Editing | `item_edited` (field: name or category, with the item's source) |
| Restocking | `batch_added` (a food added while an older batch is still in the fridge: category, source, existing batches, days left on the oldest) |
| Streak | `streak_opened` (state: safe, at_risk, saver, broken, none; days) |
| Usability tests | `test_profile_started`, `test_profile_erased`; every event from a test profile carries `test_profile: true` (filter these out of real usage) |
| Core loop | `item_added`, `recipe_cooked` (with `source`: ai or builtin), `quest_checkin`, `weekly_checkin` |
| Recipes | `recipes_generated` (count, cached), `recipes_failed` (reason) |
| Growth | `referral_shared`, `email_prefs_changed` |
| Churn | `account_deleted` (with the reason picked in the exit survey) |

**The funnel view** (Supabase SQL editor): `select * from private.growth_funnel;` shows signed up → onboarded → scanned a receipt → first rescue → active in the last 7 and 30 days.

**What to watch**

- Activation: % of new users who reach a first rescue within 3 days
- Scan health: `scan_failed` vs `scan_completed`, and how many scanned items get confirmed
- Scanner accuracy: `scan_corrected` per `scan_confirmed`, split by receipt vs photo
- Restocking early: how often `batch_added` fires, and how often the older batch was already past its date (`oldest_expired`)
- Retention: active in the last 7 days / signed up
- Churn reasons: most common `account_deleted` reason
- Silent churn: % of signed-up users with no activity in 30+ days (`last_active_at` in Supabase), and how many come back after a re-activation email

## Growth funnel

| Stage | What happens |
| --- | --- |
| Awareness | **App Store listing**: screenshots of the pixel fridge and Sprout, searchable for terms like food waste, fridge tracker and expiry reminder. **Word of mouth**: Profile → Share my progress sends a short "I rescued N items this week" message to friends and housemates. **Social**: short pixel-art clips on TikTok and Instagram Reels showing a fridge being rescued. **Communities**: student residences and shared-fridge households, plus sustainability and food-waste groups. |
| Acquisition | Google sign-in (with account picker). New users get onboarding, then a welcome email. |
| Activation | Day 1: nudge to scan a receipt. Day 3: nudge toward a first rescue, naming items about to go off. After the first rescue: point to Recipes. 10 rescues: a celebration email. |
| Engagement | Weekly recap email every Sunday: items saved, $ kept, Sprout's level, what's expiring. Also on demand from the app. |
| Re-activation | 7, 14 and 30 days away: "Sprout misses you", then "A fresh start", then a last email saying reminders stop. |
| Churn | Two kinds. **Silent churn** (the common one): the app is still installed but unused for 30+ days, after the last re-activation email goes unanswered. We stop emailing; they come back into the funnel whenever they open the app. **Explicit churn**: deleting the account asks why first and offers a tip for "too much effort" or "kept forgetting". A confirmation email follows. |

## Class demo vs real launch

**Working now (class demo)**: built, live and running at class-project scale.

- Analytics: PostHog events and the Supabase funnel view
- Google sign-in, onboarding for new users only, welcome email
- All lifecycle emails: activation, 10-rescue milestone, weekly recap, re-activation and the 30-day stop
- Email settings in the app, one-click unsubscribe, exit survey and account deletion
- Share my progress (a text message only, with no download link)
- Scan groceries: every photo, receipt or groceries, goes to Gemini to list the food (10 a day)
- Quick AI recipes (20 min or less) from Gemini's free tier, built from what's expiring, with 6 built-in recipes as a fallback

**Needed for a real launch**: planned, not built or done yet.

- App Store listing and TestFlight: the app currently runs only as a development build
- A download link in Share my progress, and referral tracking (the database already gives each user a referral code)
- Social clips and community outreach
- Push notifications (today all nudges are email)
- Privacy policy, App Store privacy labels and a published Google sign-in app name
- Remove "University of Toronto class project" from the email footer
- Paid tiers once we grow: Resend's free plan caps us at 100 emails a day, and the daily email job handles about 1,000 users
- Replace the flat $4-per-item estimate with real prices from scanned receipts

## Guardrails

- At most one lifecycle email per person every 3 days, none on Sundays, never the same email twice.
- Recaps stop after 30 days of inactivity.
- Every email type can be turned off in the app (Daily nudge) and has a one-click unsubscribe.
- Tips & news are opt-in only (CASL).
- Runs on Resend's free plan (100 emails/day).

## Stack

Expo app · Supabase (auth, database, scheduled jobs, edge functions) · Resend from mail.fridge-pal.com · Gemini Flash free tier for quick recipes (only food names are sent) · PostHog · receipt and grocery photos are read by Gemini and not stored.

## Where things live in the code

- PostHog events: `mobile/src/store/fridgeStore.ts`, `mobile/src/lib/posthog.ts`
- Activity tracking: `mobile/src/app/_layout.tsx` (`touch_activity` on sign-in and foreground)
- Emails: `supabase/functions/` (`welcome-email`, `weekly-recap`, `lifecycle`, `unsubscribe`, `delete-account`, shared layout in `_shared/email.ts`)
- AI recipes: `supabase/functions/recipes`, `mobile/src/lib/recipes.ts`
- Grocery scanning: `mobile/src/lib/scan.ts` (receipt or photo), `supabase/functions/haul`, shared Gemini calls in `supabase/functions/_shared/gemini.ts`
- Funnel view, schedules and email tables: `supabase/migrations/20261014200000_growth_funnel.sql`

## Words we use in the app

| Idea | Say | Avoid |
|---|---|---|
| How long food lasts | "Good for 5 days", "Good until Oct 20" | "best by", "use by", "fresh date" (real labels mean specific things; ours are estimates) |
| Food close to its date | "Use soon" (labels), "goes off" (sentences) | "at risk", "expiring", "goes bad" |
| Phone reminders | "Nudges" | "digest", "reminders" |
| Email reminders | "Reminder emails" | "nudges" |
| Adding by camera | "Scan groceries" (receipt or food photo) | "Scan a receipt" |

Write button, title and section labels in normal case ("Cook this"); the components display them in capitals, and screen readers read them naturally.
