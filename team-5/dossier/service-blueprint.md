# Service blueprint

> Prepared on 3 and 4 December 2026 for Team 5's final submission. Compiled after the fact from the repository record at commit `9d42e45`, with AI assistance (Claude Code). It describes what the files in this submission show; it is not a record written at the time.

Dossier index

Forme is a phone app, with companion watch apps, for planning and recording workouts and meals. Its five tabs are Today, Meals, ForMe (the AI coach), Train and Me. This blueprint follows one adult from first launch to account deletion. See also the [system map](system-map.md), [risk analysis](risk-analysis.md) and [spike logs](spike-logs.md).

## How to read this

Each stage table has seven layers.

- **Evidence**: what the person sees or receives.
- **Person's actions**: what the person does.
- **Frontstage**: what the app shows and does in response.
- **Backstage**: on-device logic and backend work the person does not see.
- **Support**: third-party services, data sources and team operations.
- **AI role and decision point**: where AI proposes and the person decides.
- **Failure and recovery**: how the stage fails and recovers.

The blueprint describes the implemented prototype as the source files show it. *Italics* mark on-screen labels copied from the source. Timings and usage figures are not recorded. [Where the service is thin](#where-the-service-is-thin) lists what was checked, and how.

## The journey at a glance

```mermaid
flowchart LR
  S1["1 First run and consents"] --> S2["2 Plan with the coach"]
  S2 --> S3["3 Work out on phone or watch"]
  S3 --> S4["4 Eat and record food"]
  S4 --> S5["5 Check in and Journal"]
  S5 --> S6["6 Change or reject a plan"]
  S6 --> S7["7 Reminders"]
  S7 --> S8["8 Data control"]
```

This is one possible order. Stages 3 to 5 repeat. Stages 6 to 8 can happen at any time.

## Stage by stage

### 1. First run, sign-in, onboarding and consents

| Layer | What happens |
| :-- | :-- |
| Evidence | A welcome card with two required boxes (*I’m 18 or older*; *I accept the terms and have read the privacy notice*) and a closed *Optional health permissions* section. Then one question per card, and a review. |
| Person's actions | Ticks both boxes. Answers each card or taps *Skip for now*. May switch on *Save optional body & health details*. Taps *Sign in & save*, creates an account, confirms it by email. |
| Frontstage | Twelve base questions, plus follow-ups only where an answer calls for one. The review lists *What will be saved* and what is held back. |
| Backstage | Answers given before sign-in wait in a draft on the device. With health storage off, new body and health answers are not saved. Saving creates no plan, workout or body record. |
| Support | Supabase, the hosted backend (sign-in, database, server functions). An email service delivers the confirmation link. |
| AI role and decision point | No AI call. The person decides what is stored and, with a second switch (*Let AI use my saved health context*), whether AI may use it. Both start off. A skipped health question is stored as "Prefer not to say", never as "None known". |
| Failure and recovery | Sign-in errors get specific messages. *Resend confirmation email* unlocks after a wait. A failed save keeps the answers. |

### 2. Getting a plan with the coach

| Layer | What happens |
| :-- | :-- |
| Evidence | *ForMe* first shows *I draft. You decide what to save.* and lists what goes to the AI provider. Plans arrive as cards tagged *Draft · Not saved*. |
| Person's actions | Types or records a message and taps *Send*. Taps *Open & edit*, changes the draft by hand or with *Ask AI to adjust…*, then *Confirm & save* or *Cancel draft*. |
| Frontstage | The card shows the plan, its scope and a reason. Workout items can be added, removed, reordered or edited. Train and Meals stay unchanged until confirmation. |
| Backstage | The `coach` server function checks the session and a per-account limit. A separate model call screens the topic: off-topic requests get a fixed redirect, no draft. On confirmation the database checks ownership and plan version, then writes a new version. |
| Support | An OpenAI model, called only from the server. New exercises must come from a catalogue of 60 movements. |
| AI role and decision point | AI asks, drafts and revises. The person edits, confirms or cancels. Saved health details reach the model only with both consents, re-checked before each request; typed messages always go. |
| Failure and recovery | A failed reply says saved plans are unchanged. An unconfirmed send offers *Retry same message*. An expired provider key stopped the coach; it was replaced on 16 November. |

### 3. Working out on the phone and the watch

| Layer | What happens |
| :-- | :-- |
| Evidence | A workout card in Today or Train opens *Ready when you are.*, with *Start workout* and *Send to watch*. After saving: *Workout saved*. |
| Person's actions | Ticks each set after doing it; can change reps, weight or movements. Taps *Finish*, then *Save workout*. On a watch: confirms sets on the wrist, then taps *Save workout to Forme* on the phone. |
| Frontstage | The app ticks nothing for the person. *Mark remaining sets done* asks first: *Only confirm work you actually did.* Unfinished sets stay unfinished when a partial workout is saved. |
| Backstage | Saving writes one session and one activity summary under one ID, so retries cannot duplicate. The watch gets no body data, sign-in tokens or AI context, and keeps its result until the phone confirms the cloud save. Heart rate stays on the watch. |
| Support | Apple WatchConnectivity and HealthKit; Wear OS Data Layer and Health Services. |
| AI role and decision point | No AI call in a session. Set feedback never changes a weight: the person enters and confirms the next one. The watch's opt-in repetition count never completes a set. |
| Failure and recovery | A draft stays on the device; *Continue workout* resumes it. *Retry save* re-sends the same workout. A disconnected watch keeps its result; *Retry watch confirmation* sends the receipt again. |

### 4. Eating and recording food

| Layer | What happens |
| :-- | :-- |
| Evidence | *Meals* has *Menu*, *Recipes* and *Shopping*. A photo result reads *Estimated range · not a measured nutrition label*. |
| Person's actions | Plans with *Plan with coach* or *Plan a meal*. Records with *Mark eaten*, or by search, barcode or photo, then checks the values and confirms. May tap *Add ingredients to shopping list*. |
| Frontstage | Before sending a photo, the screen says it goes to OpenAI and is not saved by Forme. The shopping list says buying an item does not record eating it. |
| Backstage | `food-lookup` searches a bundled catalogue and sends only a barcode number to Open Food Facts. `food-photo` returns an estimate and stores no image. Missing values stay unknown. The server derives shopping items from the person's own plan version. |
| Support | Health Canada's Canadian Nutrient File (5,993 foods), menus of four Canadian restaurant chains (876 entries), Open Food Facts, a 100-recipe library, OpenAI. |
| AI role and decision point | AI proposes meal plans, a calorie and macronutrient range from a photo, and suggested daily targets (*Coach suggestion · not saved yet*). Each stays a draft until confirmed. The person can add a note and tap *Analyze again · new request*, edit the values, or *Switch to manual entry*; *Use these targets* only fills editable fields. Search and barcode use no AI. |
| Failure and recovery | A failed photo estimate adds nothing and offers manual entry. An unmatched barcode suggests creating a label from the package. |

### 5. Daily check-in and the monthly Journal

| Layer | What happens |
| :-- | :-- |
| Evidence | In Today, *Daily check-in* asks *How’s your energy today?* Once saved: *Checked in*, with *Update* and *History*. In Me: *Journal*, a month calendar of recorded workouts. |
| Person's actions | Picks an energy level from 1 to 5 and taps *Check in*. May tap *Ask coach for a lighter version*. In the Journal, opens a day to see its saved sets. |
| Frontstage | The card says *Energy saves here. Coach drafts changes for your review.* The coach shortcut only fills in a message; the person still taps *Send*. |
| Backstage | A check-in is saved only when optional health storage is on. Rewards, shown as gems, are issued by the database, not the app. |
| Support | Supabase only. |
| AI role and decision point | No AI call. A check-in never changes a plan; a change needs a coach draft that the person confirms. |
| Failure and recovery | *Check-in wasn’t saved. Your choice is kept; try again.* With health storage off, the card leads to the privacy choices and records nothing; earlier history stays viewable. |

### 6. Changing or rejecting a plan

| Layer | What happens |
| :-- | :-- |
| Evidence | A pending card offers *Cancel draft*. A proposed change to a saved plan shows *Review changes · before and after*. In Meals, *Manage meal plans* lists *Edit*, *Dates*, *Delete* and *History*. |
| Person's actions | Cancels a draft, or edits it and confirms. Asks the coach to adjust a saved plan. Edits a workout plan by hand (*Save my plan*) or deletes a meal plan. |
| Frontstage | *Draft cancelled. Your saved plans stay as they are.* Closing the editor with unsaved edits asks *Keep your changes?* *Undo* restores the draft from before an AI adjustment, an added movement or a removal. |
| Backstage | A save succeeds only against the current plan version. The server never trusts ownership, versions or before-snapshots sent by the app. A deleted plan leaves the active list; its versions and past records stay. |
| Support | Supabase database functions; OpenAI when the coach adjusts. |
| AI role and decision point | AI proposes a change beside the original, with its scope and reason. The person accepts, edits or rejects it. Generating, revising, rejecting or retrying a draft never changes an active plan. |
| Failure and recovery | A replaced draft cannot be saved, and one confirmed elsewhere cannot be cancelled; the app says so. On a version conflict nothing is saved; the app keeps the edits and asks for a fresh AI review. *History* shows earlier versions; no control that restores one was found. |

### 7. Reminders and notifications

| Layer | What happens |
| :-- | :-- |
| Evidence | A *Reminders* group with four switches: *Daily check-in*, *Training days*, *Come-back nudge* and *Weekly recap*. Notifications use fixed English text with no workout, food or body details. |
| Person's actions | Opens Me, *App & account*, *App preferences*. Taps *Turn on reminders* and answers the system prompt. Can set a time, send a test notification or tap *Turn off all reminders*. |
| Frontstage | Reminders stay off until turned on; only that tap triggers the permission prompt. A tapped notification opens Today, Train or Meals for the signed-in account only. |
| Backstage | The app schedules local reminders seven days ahead. A scheduled job calls `push-nudges` every 15 minutes for the longer-absence come-back nudge and the weekly recap, capped at one a day and three in seven days per account, with no resend. |
| Support | Expo push service, Firebase Cloud Messaging and Apple Push Notification service; the team holds the credentials. |
| AI role and decision point | No AI. The person decides whether any reminder exists, and which kinds. |
| Failure and recovery | If permission is refused, the app says so and offers *Open settings*. Without a push connection, local reminders still work; the status reads *Server reminders · Not connected*. Signing out clears reminders from the device. |

### 8. Data control: export, privacy settings, account deletion

| Layer | What happens |
| :-- | :-- |
| Evidence | Under *App & account*, *Privacy & account* groups *Health data choices*, *Product analytics*, *Your data* and *Account*. ForMe's *History* offers *Delete conversation*. |
| Person's actions | Switches *Save optional body & health details* and *Use saved health context with AI*. Turns analytics on or off. Taps *Export my data*. Deletes a conversation. Types DELETE and taps *Permanently delete account*. |
| Frontstage | AI health sharing and analytics start off. Export warns that its JSON file is not password protected. The app says turning sharing off does not erase what was already sent, and deletion cannot be undone. |
| Backstage | Export reads only the person's own rows and omits passwords and sign-in tokens. Turning analytics off deletes stored usage history. `delete-account` takes the account from the verified session, never the request; the app then clears that account's device drafts and reminders. |
| Support | Supabase. Stored data is not end-to-end encrypted, so project administrators can read it; they also see aggregate analytics reports. |
| AI role and decision point | No AI. The person sets how much the AI may know and removes what Forme holds. |
| Failure and recovery | A failed export says no complete file was exported. An unconfirmed deletion can be retried; *Retry device cleanup* finishes an interrupted cleanup. A privacy choice that fails to save keeps the previous setting. |

## Lines that matter

**Line of interaction.** The person meets Forme in five tabs, the watch app, notifications, one confirmation email and the exported file. The only contact the system starts is a reminder, after opt-in.

**Line of visibility.** The person does not see the topic check, the context assembled for the model, consent re-checks, version checks or request limits. *Privacy & data* says Forme is not end-to-end encrypted: its servers and service providers can access what is submitted. No screen read for this document shows the exact text sent to the model. AI work is inspectable through its output: the introduction lists what is sent, drafts are tagged *Draft · Not saved*, changes show before and after with scope and reason, and photo and voice screens name OpenAI before sending.

**Line between proposal and record.** A plan, an AI draft, a shopping item and a record of what happened are separate objects; saving one never creates another. A plan or record needs the person's own tap: *Confirm & save*, *Mark eaten*, *Confirm & log food*, *Save workout*, *Check in*. The database holds the same line: the app cannot write plans or rewards directly.

## Where the service is thin

Every stage is implemented in source. The records show all 30 database migrations applied and each server function deployed to the team's hosted backend: six read back on 3 December, the other five in October records (see the [system map](system-map.md)). The final joint source passed 1,462 automated tests, which use a synthetic (stand-in) AI provider. Test builds reached internal testers through TestFlight and Google Play on 3 December; no acceptance run on those builds is recorded. Evidence from physical devices is limited to isolated reports.

| Stage | Strongest check recorded |
| :-- | :-- |
| 1 | Browser checks with fictional answers; one reported phone sign-in, 21 October |
| 2 | Three live turns in a signed-in browser, 9 October; defects reported from test builds |
| 3 | Browser previews, watch unit tests and automated builds; pairing and sensors not verified |
| 4 | One live photo call on a generated image: a smoke test, not an accuracy check |
| 5 | Browser assertions, 2 December |
| 6 | A pending change left the stored plan unchanged, 9 October |
| 7 | One test notification sent from a PC control, reported by the team as shown on an iPhone, 22 October; scheduled reminders not verified on a device |
| 8 | Row-level security (each account reaches only its own rows) on all 46 tables; deletion cascades checked in the database with synthetic accounts, not end to end from a phone |

- **No user sessions.** The Sketch 1 worksheet says none were conducted, and the files read record none for the app. Recorded feedback came from the team trying test builds.
- **Coach quality.** Automatic rules ran on 240 synthetic scenarios (23 November). The record says this is not a trainer's rating.
- **Plan control.** In the source read, the plan manager appears in Meals only, and the draft editor changes workout items only.
- **Not built.** Phone connections to Apple Health and Health Connect history; payment behind the *Plans* preview. The interface is English only: Chinese strings remain in the source but are switched off.
- **Not in a stage.** Body measurements have no stage here; the chat draft marked *BODY UPDATE · NOT SAVED* is in the [system map](system-map.md). Screen readers and larger text were not checked on devices ([risk analysis](risk-analysis.md), R13).
- **Privacy limits.** Leaked-password protection is off. Administrator multi-factor sign-in, backup recovery and provider retention are recorded as not verified.

## Sources

Several records are written in Chinese.

- All stages: [README.md](../README.md), the team work log, PRODUCT.md, form-v4-phase1.md, [shared contracts](../health-app/shared/), [server functions](../health-app/backend/supabase/functions/), [migrations](../health-app/backend/supabase/migrations/), [Workspace.tsx](../health-app/mobile/src/features/Workspace.tsx).
- Stage 1: forme-onboarding-2026-12-03.md, forme-auth-confirmation-fix-2026-10-21.md, [Onboarding.tsx](../health-app/mobile/src/features/Onboarding.tsx), [Auth.tsx](../health-app/mobile/src/features/Auth.tsx), [PrivacyNotice.tsx](../health-app/mobile/src/components/PrivacyNotice.tsx).
- Stages 2 and 6: coach-slice.md, forme-ai-card-editor-2026-12-02.md, forme-chat-sessions-2026-12-03.md, product-foundation.md, [scope.ts](../health-app/backend/supabase/functions/coach/scope.ts), [CoachScreen.tsx](../health-app/mobile/src/features/coach/CoachScreen.tsx), [ProposalCard.tsx](../health-app/mobile/src/features/coach/ProposalCard.tsx), [CoachPlanEditor.tsx](../health-app/mobile/src/features/coach/CoachPlanEditor.tsx), [WorkoutPlanEditor.tsx](../health-app/mobile/src/components/WorkoutPlanEditor.tsx).
- Stage 3: workout-routines-sessions.md, forme-workout-feedback-2026-11-25.md, forme-watch-native-2026-12-03.md, forme-watch-plan-integration-2026-12-03.md, forme-phone-watch-test-release-2026-12-03.md, [wearables README](../health-app/wearables/README.md), [WorkoutSessionScreen.tsx](../health-app/mobile/src/components/WorkoutSessionScreen.tsx), [WorkoutScreen.tsx](../health-app/mobile/src/features/workout/WorkoutScreen.tsx), [WatchScreen.tsx](../health-app/mobile/src/features/WatchScreen.tsx).
- Stage 4: nutrition-body-features.md, [data README](../health-app/data/README.md), [MealsHome.tsx](../health-app/mobile/src/components/MealsHome.tsx), [NutritionScreen.tsx](../health-app/mobile/src/features/NutritionScreen.tsx), [FoodPhotoCapture.tsx](../health-app/mobile/src/components/FoodPhotoCapture.tsx), [FoodPortionEditor.tsx](../health-app/mobile/src/components/FoodPortionEditor.tsx), [NutritionTargetEditor.tsx](../health-app/mobile/src/components/NutritionTargetEditor.tsx).
- Stage 5: forme-reminders-checkin-2026-12-02.md, forme-explore-rewards-history-2026-12-02.md, [CheckInCard.tsx](../health-app/mobile/src/components/CheckInCard.tsx), [JournalCalendar.tsx](../health-app/mobile/src/components/JournalCalendar.tsx).
- Stage 7: push-reminders-setup.md, forme-account-reminders-2026-10-22.md, [ReminderPreferences.tsx](../health-app/mobile/src/components/ReminderPreferences.tsx).
- Stage 8: forme-privacy-analytics-2026-12-03.md, [preferences.tsx](../health-app/mobile/src/app/%28main%29/preferences.tsx), [HealthPrivacyPreferences.tsx](../health-app/mobile/src/components/HealthPrivacyPreferences.tsx), [AnalyticsPreferences.tsx](../health-app/mobile/src/components/AnalyticsPreferences.tsx), [ExportAccountData.tsx](../health-app/mobile/src/components/ExportAccountData.tsx), [DeleteAccount.tsx](../health-app/mobile/src/components/DeleteAccount.tsx).
- Gaps: forme-eval-2026-11-23.md, sketch-1-session-notes.md, [SubscriptionPlans.tsx](../health-app/mobile/src/components/SubscriptionPlans.tsx), [mobile README](../health-app/mobile/README.md).
