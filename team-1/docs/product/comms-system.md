# FridgePal comms system

How FridgePal talks to people across the growth funnel, by email and by push, without doubling up.

## Each channel has a job

| Channel | Owns | Why |
|---|---|---|
| **Phone notifications** (local, `mobile/src/lib/nudgePlan.ts`) | Anything tied to a moment: food that's due, the last day, the next-morning check-in, streaks, first-week tips, the day-3 win-back | Works offline, fires at the right minute, already knows the fridge |
| **Server push** (`smart-reminders`, `household-push`) | What the phone can't know: food reminders across devices, and what housemates did today | Needs the Apple developer account to reach phones (see "When the licence lands") |
| **Email** (`lifecycle`, `weekly-recap`, `welcome-email`, `delete-account`) | The look back, anything meant to be forwarded, and reaching people who muted or deleted the app | Long-form, forwardable, reaches people outside the app |

## The activation ladder

There's no waitlist: the funnel starts at sign-in. Everyone is on exactly one step (`lifecycle/rules.ts`, `stepOf`). Each step's nudges are timed from when the person reached that step, and stop as soon as they move up.

| Step | Goal | Phone and in-app | Email |
|---|---|---|---|
| 0 · Signed in, onboarding not finished | Finish onboarding | Onboarding resumes | `onb_1` (+1 day), `onb_2` example forecast (+4 days), then stop |
| 1 · Onboarded, empty fridge | Get food in | First-fridge prompt; push day 1 and 3 | Persona welcome; `act_scan` (+2 days if not scanned); `act_three` (+5 days) |
| 2 · Stocked, no rescue | First rescue | Food reminders, last day, check-in, Tonight's rescue | `act_first_rescue` (+2 days after the first food) |
| 3 · Started, 1–2 rescues | Third rescue | Level-up, streak | `act_next_1`, `act_next_2` with progress (+3 days after the last rescue); `act_recipe` days 5–21 |
| 4 · Activated, 3+ rescues | Weekly habit | Streaks, milestones | Weekly recap, three tiers by rescues in 14 days |
| Shared | Housemates rescue too | "Sam stocked the fridge"; "Share a fridge?" after 5 solo rescues | "Forward your week" clipping |
| Dormant: stocked, then 7+ days idle | Come back | Day-3 win-back | `re7`, `re14`, `re30` (January opt-in or stop for good) |
| Deleted | Learn why | — | Deletion receipt with an anonymous exit question |

Activated = 3 rescues. Once real people go through it, check that three predicts who is still rescuing four weeks later, and move the bar if not.

Real accounts only: usability-test profiles are anonymous (no email) and are left out of sends and of `private.activation_ladder`. The recap only goes to people with food in their fridge.

Milestones (10, 25, 50 … rescues) fold into that week's recap instead of being their own email.

## Notifications

Notifications own the moment. Most are planned on the phone (`nudgePlan.ts`), so they work offline and fire at the minute the person chose; the server adds other devices and housemates.

**How a day is chosen**

1. At most 3 a day. When more apply, the most useful win: food, last day, check-in, quick check, streak, activation, win-back, level up, milestone, grocery day, share, weekly, tip.
2. Food reminders arrive at the person's chosen time (5 PM by default). Others have fixed slots: last day 6 PM, check-in 9 AM, streak 7:30 PM, grocery day 6 PM, weekly Sunday 6 PM.
3. Four switches in Settings: Food, Streak, Weekly, Tips. No permission, no notifications.
4. Buttons act from the lock screen: Used it, Tossed, Still good, Snooze, Cook it, Ideas, Scan groceries, Shopping mode.
5. Win-backs only fire if the app stays closed; opening it reschedules them. Everything else fires once and is remembered.
6. Email follows, never doubles: recap email on means no Sunday look back on the phone; reminder emails on means the win-back stops after day 3.

| Stage | Notification | When | Example | Buttons | From |
|---|---|---|---|---|---|
| Acquisition | Empty fridge | Day 1 and 3 if nothing added | Your fridge is waiting | Opens Add food | Phone |
| Acquisition | First-week tips | Days 2, 4, 6 | Tip: hold and slide | Opens the matching screen | Phone |
| Daily loop | Food reminder | Chosen time, last 20% of shelf life | Use your spinach today. | Used it, Ideas | Phone or server |
| Daily loop | Dinner idea | Chosen time, when a recipe uses what's due | Tonight: spinach omelette | Cook it, Not tonight | Phone |
| Daily loop | Tonight's rescue (Live Activity) | Chosen time until midnight | The 2–3 things to use tonight | Used it | Phone |
| Daily loop | Last day | 6 PM on the last good day | Last day: berries | Used it, Snooze | Phone |
| Daily loop | Morning check-in | 9 AM the day after the date | How's the milk? | Used it, Tossed, Still good | Phone |
| Daily loop | Quick check | Several items past date, nothing logged | 4 items need a quick check | Opens fridge check | Phone |
| Daily loop | Grocery day | 6 PM on the usual shopping day | Back from the store? | Scan groceries / Shopping mode | Phone |
| Motivation | Streak | 7:30 PM on the day it would break | Your 9-day streak ends tonight | — | Phone |
| Motivation | Level up | Next day, one rescue away | One rescue from level 5 | — | Phone |
| Motivation | Milestone | 9 AM after 10/25/50/100/250 | 25 items saved! | Opens profile | Phone |
| Motivation | Weekly look back | Sunday 6 PM, only if recap email is off | Your fridge week | — | Phone |
| Shared | Share a fridge | Once, after 5 rescues on a solo fridge | Share a fridge? | Opens household | Phone |
| Shared | Housemate stocked up | 6 PM daily, when someone else added food | Sam stocked the fridge | Opens fridge | Server (new) |
| Reactivation | Win-back | Day 3 closed (7 and 14 too if reminder emails are off) | 4 things in your fridge | Opens fridge | Phone |

## The rules (`supabase/functions/_shared/comms.ts`)

1. **One track at a time.** 7+ days idle means re-activation only: no recap, no activation emails.
2. **Email caps.** Never two marketing emails within 3 days, never more than 2 in 7. Transactional email (welcome, deletion) doesn't count. The weekly recap only answers to the 7-day cap.
3. **Push goes first.** If a push for the same moment went out in the last 48 hours, the email waits. On the phone this is done by timing: local push leads (activation day 1/3, win-back day 3) and email follows (day 2/4, day 7+). When the recap email is on, the phone skips its own weekly look back.
4. **Nothing repeats.** Every message has a key in `comms_log`, sent once per person.
5. **No money, no shame.** No dollar amounts anywhere; quiet weeks never show zeros.

## Design: Paper (`supabase/functions/_shared/paper.ts`)

Every email opens with a Sprout picture drawn in the same riso style as the app's Paper food art (waving, cheering, chef hat, dozing, droopy, party hat), and Sprout talks in a speech bubble. Food rows show their illustration and a "Today!" sticker; stats are pastel stickers; the recap has a three-day fridge forecast. Pictures are drawn by `supabase/scripts/email-art/draw.py` and served by the `email-art` function (bundled PNGs, cached for a year, alt text on every one).

Underneath, it mirrors the app's Paper theme: white sheet on warm paper (`#EFEBE3`), ink `#141414`, one red accent `#D9261C`, Instrument Serif headlines and italic decks, Inter body, ink rules instead of boxes, square corners on buttons. Blocks: masthead with double rule, red kicker, stats (big serif numbers between hairlines), item rows, numbered steps, red-ruled note, dashed "clipping" for forwarding, outlined answer chips, the ink button with the red arrow square. References studied on emaillove.com: Food52 Tasting Notes, Bon Appétit, Quartz, Morning Brew, Aesop, SSENSE, Rest; win-back and goodbye patterns from KAYAK, Doppler and Grammarly.

Email-client safety: tables and inline styles only, no background images, solid `bgcolor`s, light scheme only, web fonts with Georgia and system-sans fallbacks.

Preview every email:

```
npx deno@2.9.6 run --allow-write supabase/scripts/render_emails.ts email-previews
python3 supabase/scripts/email-art/draw.py email-previews/art
```

## Measuring it

- Server: PostHog `comms_sent` with `channel`, `moment`, `tier` and a count. Never who.
- App: every email button opens `fridgepal://…?src=email&m=<key>`, and the app records `comms_opened`. Remote pushes carry `remote: '1'` so `nudge_opened` tells push from local.
- **Holdout:** 1 in 10 people (`inHoldout`, stable per person) get their lifecycle emails planned and logged with `held = true` but not sent. Compare activation and retention against everyone else to see what the emails actually cause. Transactional email and the recap are never held.
- **Ladder:** `private.activation_ladder` counts people per step, plus the holdout's activation.
- **Per message:** sent, then `comms_opened`, then whether the person reached the next step within 48 hours.

## Still to build

1. In-app messages: the only channel that reaches everyone (no email, no push permission). Empty states, a "one to go" banner, step celebrations.
2. Ask for push again right after the first rescue, when the value is obvious (today it's asked in onboarding).
3. Event-triggered sends: "scan done, here's what's due first" minutes after the scan, from a database trigger, instead of the daily job.
4. Resume onboarding at the question people left.
5. Treat push `DeviceNotRegistered` as an uninstall: stop pushing, let email carry the win-back.
6. A one-question survey at day 14 for activated people: what almost made you stop?

## When the licence lands (for Lala)

Nothing in the comms code needs to change. Server push is built and waiting on these steps:

1. **Give the app a push project.** The app has no Expo project ID yet, so it can't get push tokens and falls back to on-phone reminders. In `mobile/`, run `npx eas-cli init` (adds `extra.eas.projectId` to `app.json`) and commit it.
2. **Upload the push key.** In the Apple developer account, create an APNs key (Keys → +, tick Apple Push Notifications service). Then `npx eas-cli credentials` → iOS → Push Notifications → add the key.
3. **Build with the paid team.** Stop stripping `aps-environment` from `ios/FridgePal/FridgePal.entitlements` (that was only for the free personal team), then build and install as usual.
4. **Optional:** if the Expo project has enhanced push security on, add `EXPO_ACCESS_TOKEN` as a Supabase function secret (Dashboard → Edge Functions → Secrets). Enter it yourself; never paste it in chat.
5. **Check it:** turn on Smart Reminders in the app, then `select count(*) from public.smart_reminder_devices;` should go up. `smart-reminders` and `household-push` reach phones from then on.

## Going live (separate from the licence)

**Done on Nov 16, 2026:** migration applied and all 8 functions deployed. The first new daily run is Nov 17 at 11 AM Toronto; the first tiered recap is Sunday Nov 22. The steps below are kept for reference.

Merging to `main` deploys nothing. To switch the comms on:

1. Apply `supabase/migrations/20261116163906_comms_system.sql`. It only adds things (the message log, two profile columns, exit answers, the ladder view, the housemate-push schedule), so builds already on phones are unaffected.
2. Deploy (Supabase CLI: `npx supabase functions deploy <name> --project-ref lekajmqlkxdgiclcrhpy --use-api`, adding `--no-verify-jwt` where listed) `lifecycle`, `weekly-recap`, `welcome-email`, `unsubscribe`, `delete-account`, `waitlist`, `household-push` and `email-art`. Keep `verify_jwt` off for `unsubscribe`, `email-art`, `waitlist`, `lifecycle`, `weekly-recap` and `household-push` (email links and cron calls carry no user token; the cron ones check `x-email-secret`).
3. Dry-run first: `POST /functions/v1/lifecycle?dry=1` with the `x-email-secret` header returns everyone's step and next message without sending.
