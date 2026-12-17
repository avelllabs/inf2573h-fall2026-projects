# System map

> Prepared on 3 and 4 December 2026 for Team 5's final submission. Compiled after the fact from the repository record at commit `9d42e45`, with AI assistance (Claude Code). It describes what the files in this submission show; it is not a record written at the time.

Dossier index

## What this map shows

Forme is a phone app with an AI coach, a hosted backend and two watch apps. This map shows its parts, who takes part, the data objects, where AI sits and where the person decides. Claims keep to four levels: in source, deployed, checked on a physical device, or not built or not verified. Related: [service-blueprint.md](service-blueprint.md), [risk-analysis.md](risk-analysis.md).

## People and parties

| Who or what | What it does | What it can see |
| :-- | :-- | :-- |
| Person using the app | Plans, reviews AI drafts, confirms or declines them, records what happened, sets consents. | Only their own rows, under row-level security (RLS), a database rule that filters rows by owner. |
| Team operating the prototype | Runs the hosted backend and test releases. | Administrators can read stored data in plain text. |
| Supabase | Hosts sign-in, the PostgreSQL database and server functions (Edge Functions). | All stored data. Not end-to-end encrypted. |
| OpenAI | Returns coach replies, plan drafts, photo estimates, transcripts and suggestions. | Each request's content: the message, recent conversation, training preferences, saved plans and drafts, or a photo or recording. Saved health details only with the person's permission. |
| Open Food Facts | Returns a packaged product for a barcode. | The product code only. |
| Expo push service, then Apple and Google | Deliver reminders. | A push token, fixed text and an internal account id. |
| Bundled catalogues in [health-app/data](../health-app/data/) | Foods, menu items, recipes and exercises, shipped as files. | Nothing. |

## Components and trust boundaries

A trust boundary is a line where data passes to a party with different access.

```mermaid
flowchart LR
  subgraph devices["Boundary 1 - devices held by the person"]
    subgraph phone["Phone app"]
      today["Today tab"]
      meals["Meals tab"]
      forme["ForMe tab<br/>AI coach chat"]
      train["Train tab"]
      me["Me tab"]
      core["App core<br/>session token and public settings<br/>no AI provider key"]
    end
    applewatch["Apple Watch app"]
    wearwatch["Wear OS app"]
  end
  contracts["Shared contracts<br/>types and validators"]
  demotool["Team demo control<br/>on the presenter PC"]
  subgraph teamcloud["Boundary 2 - backend operated by the team on Supabase"]
    auth["Auth<br/>sign-in and session tokens"]
    db["PostgreSQL database<br/>row-level security<br/>checked functions and limits"]
    subgraph aifn["Edge Functions that call OpenAI - the provider key is a server secret"]
      coach["coach"]
      foodphoto["food-photo"]
      chatmedia["chat-media"]
      nutritionadvice["nutrition-advice"]
      bodyadvice["body-advice"]
    end
    subgraph plainfn["Edge Functions with no AI call"]
      foodlookup["food-lookup<br/>bundled food catalogue"]
      analytics["product-analytics"]
      deleteaccount["delete-account"]
      pushtest["push-test"]
      pushnudges["push-nudges"]
      demopush["demo-push"]
    end
  end
  subgraph third["Boundary 3 - third parties"]
    openai["OpenAI API"]
    foodfacts["Open Food Facts"]
    expopush["Expo push service"]
    devicepush["Apple and Google push"]
  end
  core -->|"sign-in"| auth
  core -->|"own rows and checked functions"| db
  core --> coach
  core --> foodphoto
  core --> chatmedia
  core --> nutritionadvice
  core --> bodyadvice
  core --> foodlookup
  core --> analytics
  core --> deleteaccount
  core --> pushtest
  coach --> openai
  foodphoto --> openai
  chatmedia --> openai
  nutritionadvice --> openai
  bodyadvice --> openai
  foodlookup -->|"product code only"| foodfacts
  deleteaccount --> auth
  db -->|"scheduled job"| pushnudges
  demotool --> demopush
  pushnudges --> expopush
  pushtest --> expopush
  demopush --> expopush
  expopush --> devicepush
  devicepush -->|"notification"| core
  core ---|"workout out, confirmed sets back"| applewatch
  core ---|"workout out, confirmed sets back"| wearwatch
  contracts -.- core
  contracts -.- coach
```

Arrows are calls; database calls made by functions are omitted. `push-nudges` accepts only the scheduled job's secret, `demo-push` only a short-lived secret held on the presenter PC.

| Component | In the repository | Responsible for |
| :-- | :-- | :-- |
| Phone app | [health-app/mobile](../health-app/mobile/) | Five tabs: Today, Meals, ForMe (the AI coach), Train, Me. Device-held drafts and local reminders. |
| Shared contracts | [health-app/shared](../health-app/shared/) | Types and validators shared by app and functions. |
| Database | [migrations](../health-app/backend/supabase/migrations/) | 30 migrations: tables, RLS, checked save and confirm functions, usage limits, consent guards. |
| `coach`, `food-photo`, `chat-media`, `nutrition-advice`, `body-advice` | [functions](../health-app/backend/supabase/functions/) | AI calls: coach reply and plan draft, meal photo estimate, voice transcript and photo answer, macro split, body-record draft. |
| `food-lookup`, `product-analytics`, `delete-account` | [functions](../health-app/backend/supabase/functions/) | No AI: food search and barcode lookup, opt-in usage events, account deletion. |
| `push-nudges`, `push-test`, `demo-push` | [functions](../health-app/backend/supabase/functions/) | No AI: scheduled reminders, a test notification, a presentation-day notification. Fixed text. |
| Watch apps | [health-app/wearables](../health-app/wearables/) | Apple Watch and Wear OS apps. They run a workout sent from the phone and return confirmed sets and timing. The phone records them only on **Save workout to Forme**. Live heart rate stays on the watch. |

**How far the record goes.** All of this is in source. A hosted readback on 3 December 2026 records 30 migrations applied and the five AI functions and `product-analytics` active (privacy record). October records show the other five functions deployed ([backend README](../health-app/backend/README.md), reminder setup). Test builds were made available to existing internal testers through TestFlight and Google Play internal testing (release record). On a physical device, the records read here hold only isolated reports: a phone sign-in after email confirmation on 21 October 2026 (sign-in fix), and two confirmations by the team, a demo notification seen on an iPhone on 22 October 2026 and a stable Reminders page on an installed test build (demo notifications).

## Data objects

Every object belongs to one account. Through the app, only that account can read it (RLS), and objects marked server only cannot be read at all. Project administrators can read stored rows.

| Object | Created by | Stored in | Rule that protects it |
| :-- | :-- | :-- | :-- |
| Plan, nutrition target | The person, by hand or by confirming a draft | `plans`, `plan_versions`, `nutrition_targets`, `nutrition_target_versions` | No direct writes from the app. Each save passes a checked database function with the expected version and adds an immutable version. |
| AI draft (proposal) | `coach`, after validating model output | `coach_proposals` | One to four changes, each tied to a plan id and the version it was drafted against. Changes nothing until accepted. A newer message, or a change to the saved profile or nutrition target, retires it. |
| Actual record | The person | `meals`, `food_entries`, `activities`, `workout_sessions`, `check_ins`, `sleep_records` | A photo meal or finished workout needs an explicit confirmation flag. A retry reuses its id, so nothing saves twice. |
| Shopping item | The person, by hand or from a plan recipe | `shopping_items` | The server derives recipe items from the owned plan version. Adding them records no meal. |
| Body measurement | The person | `body_records` | Needs health storage consent. Blank fields stay unknown. An earlier height is reused only if the person chooses. |
| Chat message and media | The person and `coach` | `coach_turns`, `coach_sessions`. Forme stores no photos or audio | Deleting a conversation erases its text and drafts and keeps saved plans. An emptied stub stays for usage counts. |
| Reminder | The person, by opting in | Choices and schedule on the phone. Server only: push token, platform, time zone, the two server-sent reminder choices and delivery receipts | Off until turned on and allowed by the system. The server keeps no message text or health data. |
| Analytics event | App and database triggers, after opt-in | `product_metrics_events`, server only | Fixed event names, no health or chat content. Turning analytics off deletes them. 90-day cleanup. |
| Consent | The person | `wellness_profiles` row for health choices; `product_metrics_consent` for analytics | Every choice starts off. Missing or outdated consent counts as no. The database rejects new health values without storage consent. |

## Where AI proposes and where the person decides

Bold marks real on-screen labels.

| Flow | System proposes | Person sees | To question it | To change, decline or undo | Saved only after confirmation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| Coach chat and plan drafts (`coach`) | A reply and at most one draft of one to four plan changes. | A card marked **Draft · Not saved**. **Review changes · before and after** (**Review plan changes** for a new plan) opens the original, the proposal, its scope and the reason. | Reply in chat or use **Ask AI to adjust…**. Either can return a new draft; neither saves. | **Open & edit** changes movements, sets, reps, load and rest, with **Undo**; meal drafts are read-only. **Cancel draft** declines. After saving, **History** lists earlier versions; no restore control found. | The plan change, as a new version, on **Confirm & save**. |
| Meal photo estimate (`food-photo`) | Foods with calories and macros, and a calorie range. Unclear or non-food photos get no numbers. | After a consent checkbox naming OpenAI: **Estimated range · not a measured nutrition label**. | Add a portion or ingredient note, then **Analyze again · new request**. | **Use estimate · review below** fills editable fields. **Switch to manual entry** or **Remove photo** drops it. | The meal record, on **Confirm & save estimate**. Forme does not store the photo. |
| Food lookup (`food-lookup`) | No AI. Catalogue matches or a barcode product. | A **Data source & licence** link. The barcode lookup says to verify the package label. Missing nutrients stay unknown. | Compare with the package. No control for reporting a wrong entry was found in the app source. | **Create my own label from this**, or pick another food. | The food record, on **Confirm & log food**. |
| Macro split (`nutrition-advice`) | A carbohydrate, protein and fat split for the person's own calorie target. | **Coach suggestion · not saved yet**. | Change **Preferences for AI · optional** and ask again. | **Use these targets** fills editable fields, or ignore it. | Daily targets, on **Confirm & save daily targets**. |
| Body measurements from chat (`body-advice`) | A draft body record from typed numbers, or one clarifying question. | **BODY UPDATE · NOT SAVED**. | Rewrite the message. Values are kept only if the message states them with units. | **Review & edit body record**, **Enter measurements manually** or **Dismiss draft**. | The body record, on **Confirm & save body record**. |
| Voice and photo questions (`chat-media`) | A voice message transcript, or an answer about a photo. | An editable transcript in the message box. Notices that OpenAI receives the recording or the photo. | Ask a follow-up in chat. | Edit or delete the transcript before sending. **Cancel media request**. **Remove photo**. | Nothing. A note under a photo answer says no meal or body record was created. |
| Reminders (`push-nudges`, `push-test`) | No AI. Fixed text, scheduled on the phone or sent by the server. | Four switches and status lines such as **Server reminders · Off**. | **Send test notification**, shown once the server has verified the device. | Off until **Turn on reminders**. A switch per type. **Turn off all reminders**. | Reminder choices and the device registration. |

## One proposal, step by step

```mermaid
sequenceDiagram
  participant person as Person
  participant app as Phone app
  participant coach as coach function
  participant auth as Supabase Auth
  participant db as Database
  participant ai as OpenAI API
  person->>app: Sends a message in the ForMe tab
  app->>coach: Message, request id and session token
  coach->>auth: Verify the session token
  auth-->>coach: Signed-in account, anonymous accounts refused
  coach->>coach: Validate fields, id format and message length
  coach->>db: Reserve the turn and apply usage limits
  db-->>coach: New turn, or the stored result for a repeated request id
  coach->>db: Read plans and context under the row rules of the caller
  coach->>ai: Scope check
  alt Request is out of scope
    coach->>db: Store the fixed redirect as the reply
    coach-->>app: Fixed redirect and no draft
  else Request is in scope
    coach->>ai: Ask for a reply in a strict JSON format
    ai-->>coach: Reply with an optional draft
    coach->>coach: Check plan ids, base versions and exercise ids
    coach->>db: Store the reply and a pending draft
    coach-->>app: Reply and draft
    app-->>person: Card marked as a draft that is not saved
  end
  person->>app: Reviews before and after, may edit or ask AI to adjust
  alt Person confirms
    person->>app: Taps the confirm and save button
    app->>db: Call the accept function with the reviewed draft
    db->>db: Check owner, pending state, unchanged draft, context, base version and before snapshot
    db-->>app: New plan version saved and draft marked accepted
    app-->>person: Card marked as saved
  else Person declines
    person->>app: Taps the cancel draft button
    app->>db: Call the reject function
    db-->>app: Draft marked rejected, plans unchanged
  else Plan or context changed since the draft
    person->>app: Taps the confirm and save button
    app->>db: Call the accept function with the reviewed draft
    db-->>app: Conflict error and nothing saved
    app-->>person: Edits kept, asks for a fresh AI review
  end
```

The accept function `accept_edited_coach_proposal` takes only the edited title, instructions and plan content from the phone and every identity field from the stored draft. It then runs `accept_coach_proposal`, which applies every change or none. Repeating a confirmation returns the first result. A conflict returns error `40001`. `reject_coach_proposal` only changes the draft's status. A confirmed card reads **Saved**, and its review shows the new version number.

## Guardrails

- **Server-side authentication.** Each function the app calls verifies the session token itself and refuses anonymous sign-in sessions ([coach/index.ts](../health-app/backend/supabase/functions/coach/index.ts)). [config.toml](../health-app/backend/supabase/config.toml) turns the gateway token check off, so these handler checks are the ones that apply.
- **Hosted check, 3 December 2026.** Six unauthenticated requests were refused with HTTP 401. RLS was on all 46 tables, with no client access to private tables (privacy record).
- **Input validation.** `coach` accepts only known fields, a well-formed request id and a message of 1 to 4,000 characters. A draft returned from the phone is context, never authority ([contract.ts](../health-app/backend/supabase/functions/coach/contract.ts)).
- **Output validation.** A strict JSON schema, then server checks of plan ids, base versions and exercise ids ([provider.ts](../health-app/backend/supabase/functions/coach/provider.ts), [contract.ts](../health-app/backend/supabase/functions/coach/contract.ts)).
- **Scope and safety.** Unrelated requests get a fixed redirect and no draft ([scope.ts](../health-app/backend/supabase/functions/coach/scope.ts)). The model instructions in [contract.ts](../health-app/backend/supabase/functions/coach/contract.ts) allow drafts only, rule out diagnosis and treatment, and forbid invented recipe nutrient totals.
- **Usage limits in the database.** Coach: 5 per minute and 50 per day per account, 2,000 per day overall. Photo reads: 10 per account per 24 hours ([limits migration](../health-app/backend/supabase/migrations/20261021200000_ai_daily_caps.sql)).
- **Confirmation enforced in the database** ([confirmed plans](../health-app/backend/supabase/migrations/20261009182716_coach_confirmed_plans.sql), [editable drafts](../health-app/backend/supabase/migrations/20261202190416_coach_editable_proposal.sql)).
- **Consent guard.** The database rejects new health values without storage consent ([privacy migration](../health-app/backend/supabase/migrations/20261203072331_health_privacy_enforcement_export_retention.sql)). `coach` rechecks AI consent before each provider call.
- **Evaluation harness.** Synthetic scenarios and a mechanical grader. Its [README](../health-app/ai/evaluation/README.md) says automatic passes do not establish plan suitability.

## Not built or not verified

- Physical-device acceptance of the December phone and watch builds, including camera, microphone, scanner, watch pairing and sensors: not recorded. Screen readers and larger text on devices: unverified (design notes).
- Phone connection to Apple Health or Health Connect history: not implemented. The **Plans** page shows prices, but purchases are unavailable ([mobile README](../health-app/mobile/README.md)).
- Restoring an earlier plan version: no control found in the app source.
- Editing a meal draft in the draft editor: not built.
- Professional review of coach output: a review brief exists; no completed review is recorded.
- Per the privacy record: provider retention settings, administrator multi-factor sign-in and backup recovery are not verified. Leaked-password protection is off because it needs a paid Supabase plan. Four older plan functions do not explicitly refuse anonymous sign-in sessions.
- A scheduled reminder shown on a phone: not recorded. The job is recorded running without recipients.
- Export of usage events to PostHog, an outside analytics service: recorded as disabled; unused helper code remains.
- No end-to-end encryption. No medical, legal or security certification is claimed.
- This public copy is disconnected from the team backend ([README](../README.md)).

## Sources

- Records: [README](../README.md), [backend README](../health-app/backend/README.md), coach-slice, product-foundation, form-v4-phase1, nutrition-body-features, forme-privacy-analytics, forme-security-slide-evidence, forme-ai-card-editor, forme-chat-sessions, forme-watch-native, forme-phone-watch-test-release, push-reminders-setup, forme-demo-notifications, forme-account-reminders, forme-eval, forme-trainer-eval, [wearables README](../health-app/wearables/README.md), [data README](../health-app/data/README.md), the team work log.
- App labels: [FormeDock.tsx](../health-app/mobile/src/components/navigation/FormeDock.tsx), [ProposalCard.tsx](../health-app/mobile/src/features/coach/ProposalCard.tsx), [CoachPlanEditor.tsx](../health-app/mobile/src/features/coach/CoachPlanEditor.tsx), [CoachScreen.tsx](../health-app/mobile/src/features/coach/CoachScreen.tsx), [coach.ts](../health-app/mobile/src/lib/coach.ts), [FoodPhotoCapture.tsx](../health-app/mobile/src/components/FoodPhotoCapture.tsx), [RecordForm.tsx](../health-app/mobile/src/components/RecordForm.tsx), [FoodPortionEditor.tsx](../health-app/mobile/src/components/FoodPortionEditor.tsx), [ChatMediaComposer.tsx](../health-app/mobile/src/components/ChatMediaComposer.tsx), [NutritionTargetEditor.tsx](../health-app/mobile/src/components/NutritionTargetEditor.tsx), [BodyScreen.tsx](../health-app/mobile/src/features/BodyScreen.tsx), [ReminderPreferences.tsx](../health-app/mobile/src/components/ReminderPreferences.tsx), [WatchScreen.tsx](../health-app/mobile/src/features/WatchScreen.tsx), [Workspace.tsx](../health-app/mobile/src/features/Workspace.tsx).
- Contracts and server: [shared/coach.ts](../health-app/shared/coach.ts), [shared/health-privacy.ts](../health-app/shared/health-privacy.ts), [shared/watch.ts](../health-app/shared/watch.ts), [coach_conversation_sessions](../health-app/backend/supabase/migrations/20261203072408_coach_conversation_sessions.sql), [private_product_metrics](../health-app/backend/supabase/migrations/20261203072340_private_product_metrics.sql), [push_reminders](../health-app/backend/supabase/migrations/20261021201500_push_reminders.sql), plus the files linked under Guardrails.
