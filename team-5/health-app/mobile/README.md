# Forme mobile

**December 3 coordinated phone/watch release:** Open a workout in **Train → Send to watch**, then confirm **Send this workout to watch** to use the [native Apple Watch and Wear OS clients](../wearables/README.md). Completed sets return for explicit phone review/save; previously saved routines remain available in watch management. Optional live heart rate stays on the watch. The signed phone builds include the [local Expo bridge](modules/forme-watch/README.md), and iOS 18 embeds the Watch app. Expo Go and older phone binaries do not gain this native module from a JavaScript reload. See exact testing versions, store evidence and device limits.

Expo 57 / React Native / TypeScript app for iOS and Android, with a web development preview. Forme is the product display name. Android now uses **`com.eddie.forme`**; iOS retains **`com.eddie.form`**. The `vibe5` URL scheme and existing native project names remain stable. Real Supabase authentication, PostgreSQL records and a server-side AI coach back the interface. Dated sections below retain their historical branding and Android identifier.

**December 3 reviewed native source:** The approved prototype is now implemented in shared app components: focused workout preparation, automatic movement guides, temporary set and movement edits preserving completed records, a workout calendar Journal, 30 saved-session collectibles, grouped Me settings and the original F identity. Initial onboarding includes optional gender; health storage remains separately consented. ForMe has owner-scoped conversation history/deletion, reviewable speech drafts and a single photo-question send flow. Today no longer repeats Log & reflect. Existing Meals functionality is retained. See the native release record for actual checks and delivery receipts; source integration alone does not update installed binaries.

Me → Plans displays Free and Plus at CA$7.99/month or CA$59.99/year. Purchases are unavailable: the displayed 3/30 monthly AI-change allowances and weekly Plus updates are not enforced subscription entitlements. Phone Apple Health / Health Connect history integration is not implemented; native watch training and optional live heart rate are included as described above. The privacy contract and conversation contract define compatible backend rollout requirements. Historical counts and UI descriptions below refer to their dated checkpoints.

**December 3 onboarding:** Initial onboarding and **Me → App & account → You & your goals → Review my preferences** share **12 baseline questions, one per card**, plus conditional detail cards and review. Goals support multiple choices; common answers use selections, multi-selects or age/height/weight wheels. Each card has a small topic animation. Unanswered wheels show **Select**; their positioning anchors never become saved answers automatically. Saving health details and using saved health context with AI remain independent choices. This follow-up is included in the coordinated iOS 18 / Android 14 builds, and is absent from older iOS 16 / Android 13. See the questionnaire behavior and verification record.

**December 3 phone/watch integration:** Returned sets are reviewed on the phone; trusted plan provenance stays in phone storage and the existing server validates linked completion. The iPhone Xcode target embeds the watch app through a reproducible config plugin. Wear OS uses an explicit release-version/signing gate and a separate AAB workflow. The joint release record separates signed-package checks, test-channel availability and remaining physical-device acceptance; no production store rollout is included.

Current visual direction (2026-10-22): design system and interactive preview guide. Forme uses English, System/Light/Dark appearance, shared rounded date controls and photographic plan cards, a floating dock, and **ForMe** for its AI companion. System is the fresh-install default and follows device appearance; saved Light/Dark choices remain overrides. Settings are in **Me → App & account**.

**November 24 source update, not distributed:** Workout plans and set records now distinguish per-dumbbell, total external and machine-display loads, with suggestion versus confirmed provenance. Reusing a compatible completed working load is an explicit action; it no longer silently fills blanks. A planned load must be confirmed for the active session before it can become reusable actual history. Machine reuse requires the same identified setup; kg/lbs switching preserves canonical kg. The load/history contract includes rollout order and verification limits. Apply its backend migration before distributing a new native build; source publication does not update installed apps.

The account and reminder update adds **Account → Delete account**, also reachable before onboarding completion and from profile-load recovery. Typed confirmation deletes the authenticated owner, then clears owned local drafts, session and reminders with retryable cleanup. Account switches fence obsolete SDK work. Reminders now show verified server registration, local schedule details and an explicit test with separate service-accepted/app-received states. The two new backend migrations and `delete-account`/`push-test` v1 are deployed (21 migrations total); mobile delivery requires a new installed binary because OTA is disabled. Historical pending-deletion statements below describe earlier checkpoints.

Meals includes a searchable [100-recipe library](../data/meals/README.md), with measured ingredients, preparation steps, portion-based nutrition and exact image identities. The bundled recipes use 98 explicit Canadian Nutrient File ingredient snapshots; calculated values remain estimates, and missing source nutrients stay unknown. Saved daily calorie/protein/carbohydrate/fat goals and selected-day planned totals are visible above the meals. The library's **Plan this with coach** action prepares an editable message; Send and plan confirmation remain separate. It does not mark a meal eaten. The device-feedback checkpoint describes Today check-in feedback, workout/rest date markers, composer changes and verification boundaries.

The October 23 presentation source adds actual-intake progress bars for calories, protein, carbohydrate and fat. Confirmed **Mark eaten** records increase the bars; values above a saved goal turn red and show the excess. Planned totals remain separate, with explicit kcal/g units, and missing nutrition stays unknown. **Today → Open Journal** and the named **Journal** surface in Me lead to selected-day records, including saved workout sets. Past workouts show completed, partial or incomplete status from exact dated plan marks instead of offering Start; completion of a current workout also leads to review. See the live demo release receipts and presentation script and rehearsal checklist.

The 0.3.0 source includes the original folded-f launcher icon in iOS and Android native resources, with adaptive/monochrome Android variants and a matching favicon. [Asset provenance](assets/forme/app-icon-provenance.json) records its source and formats. Updated source resources are separate from a completed signed build or TestFlight submission.

Current Android delivery profiles: `android-preview` creates an APK for direct testing; `android-play` creates an AAB for Google Play and its matching submit profile selects the `internal` track. Build and submit with the exact finished build ID using the platform workflow. The new package's build, upload, internal release and tester installation require separate receipts; historical `ca.inf2573h.form` APK evidence does not establish them.

Forme **0.3.1** includes native push configuration for Android FCM and iOS APNs, with both platform credentials configured in Expo. Reminders stay off until explicit opt-in and system permission. Settings report local scheduling and server registration separately; an unavailable push connection leaves local reminders available. Failed server unsubscribe blocks sign-out and exposes retry. Neither a successful local schedule nor a connected registration proves device delivery.

For local Android builds, place the matching **Firebase Android client** `google-services.json` in this directory, or set `GOOGLE_SERVICES_JSON` to its file path. `app.config.js` uses that environment path with the ignored local file as its fallback. `npm run android` invokes `preandroid` to validate the client configuration and copy it into the committed native project. Before running Gradle directly, run `node scripts/prepare-google-services.cjs` from this directory. Both `google-services.json` and `android/app/google-services.json` stay Git-ignored.

EAS production has a project-scoped secret **file** environment variable named `GOOGLE_SERVICES_JSON`, used by `android-play`. The Android-only `eas-build-pre-install` hook prepares the native Gradle input because committed native projects skip automatic prebuild; it skips iOS. Preview/development builds need the file variable in their selected EAS environment. Firebase client values become public compiled resources. The separate private FCM service-account key belongs only in Expo's server credentials, never in the app bundle or Git.

The backend has **19 applied migrations** after `20261022033912_workout_plan_completion`, and **Coach v13 ACTIVE**, verified on October 22 at 06:01–06:03 UTC. The new linked-workout RPC saves actual work and exact source-plan completion atomically; older unlinked saves remain compatible. The deployment receipt records the exact migration, Coach bundle and rolled-back cloud checks. The existing `push-nudges` v2 and 15-minute Cron remain separate; follow the reminder acceptance guide and platform release receipts for their outcomes. Backend deployment does not distribute new screens or assets to installed apps, establish store availability or prove physical delivery.

## Interactive phone preview

With Metro running (`npx expo start --web --port 8084`), open `http://localhost:8084/device-preview.html?screen=onboarding` to start at welcome with blank sample answers, or omit `?screen=onboarding` to open populated Today. The outer toolbar switches iPhone/Pixel and Light/Dark without reloading the app. **Start onboarding → Confirm restart** restores the sample and starts a fresh questionnaire. The `/preview` route uses actual shared screen components with an in-memory sample week, meal details/shopping, training playback/session controls and a labelled sample conversation. **Save preview preferences** opens Today with those meal/exercise fixtures; it does not generate a personal plan. **Me → App & account** changes appearance or resets the sample; **Me → Your preferences** opens onboarding. Reload clears sample plans, answers and shopping. Appearance is a device preference and persists.

Preview actions do not call the AI provider, load account profiles, save health records or clear guest onboarding drafts. Account routes are protected separately. The existing imported authentication SDK can still initialize its usual session refresh; the preview is not a zero-network test harness. Use only fictional answers in shared screenshots. Actual signed-in routes continue to use the configured backend and explicit save/plan confirmation.

The baseline order is goal, experience, age, gender, height, weight, movement considerations, training days, flexibility, session minutes, equipment and location; welcome/terms and review are separate. Health selections or retained details add individual conditional cards. Common paths do not open a text keyboard; the gender-description card opens one only after **Type a description (optional)**. Age and measurement wheels use `null` for unanswered values and `initialValue` only for positioning: explicit selection is required, and Continue never saves 30 years / 170 cm / 70 kg by default. Unit display changes preserve existing canonical precision. BMI uses the current valid pair and creates no Body journal record. Review shows consent-filtered save values. Skip remains distinct from none known; health questions are not clinical clearance or a new AI eligibility gate. Small automatic topic animations respect motion settings and stop when inactive. Stable IDs, old answer keys and profile carriers retain earlier food, sleep and presenter values. See the current source record, data contract, and new screenshots/QA (actual QA results recorded).

All **60 catalog exercises × 2 presenters = 120 studio thumbnails** are bundled in eight original atlases, matched to the existing Woman and Man presenters; [asset provenance](assets/forme/exercise-atlas-provenance.json) records the fixed identities and source files. Presenter choice is independent of gender, and unknown exercise IDs keep a neutral fallback. These are illustrative stills. The existing separate Motion guide supports play/pause, half speed and still positions; it remains a simplified educational diagram, not captured human video or a form assessment. Native glass, hardware, keyboard and accessibility acceptance requires physical-device testing. This current overview and its linked contracts supersede historical route, language and onboarding descriptions below. Signed build and submission outcomes are recorded separately in ACTION_LOG.md.

Current handoff (2026-10-12): nutrition targets/diary/shopping, Canadian food lookup/barcodes, body history/BMI, and Chat media are implemented with approved Vibe5 cloud updates. Follow the current feature document and Claude/Codex workflow; older checkpoints below describe their recorded date, not current missing features. Native recording, speech and barcode-camera acceptance requires a fresh device build.

## Development

Requires Node 22.13 or newer in the Node 22 line. Run in this directory:

```powershell
npm ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
# Set the Supabase project URL and public publishable key in .env.local.
npm start
```

The two `EXPO_PUBLIC` variables are public connection settings. Never put an OpenAI, service-role, secret or Stripe key here. Native sessions use Expo SecureStore; the web preview uses Supabase's browser session storage. Database RLS and authenticated server requests enforce authorization independently of the UI.

The conversation feature also requires the coach database migration and `coach` Edge Function in the configured Supabase project, plus server-side provider configuration. See [backend setup](../backend/README.md) and coach contracts and deployment. Missing server setup must surface as an error rather than a simulated AI response.

If an existing Metro server predates the Router migration, stop it and restart with `npx expo start --clear`. Use `npm run web` for the web preview or the existing `android` / `ios` scripts to open development clients.

## Retained feature context — earlier flow

The paragraphs below retain the earlier feature and route context. The current UI uses Today, Meals, ForMe, Train and Me, and the expanded question-card onboarding described above; the earlier sleep dial and language selector are not part of that flow. Account creation still uses email confirmation and sign-in. Guest preference drafts survive sign-in for explicit review/save (web session storage / native SecureStore); guest AI conversations and AI-plan migration are not implemented. Account preferences are editable from Me. See mobile onboarding requirements and the preference data contract.

Conversation supports learning about goals and constraints, preparing structured workout/meal drafts, and requesting adjustments to saved plans. Drafts appear as compact Plan overview cards with period, time commitment, expectations and daily items. Full steps/notes and original-versus-proposed comparisons expand inside the card. The Form companion and conversation surfaces are original designs informed by the Muse reference, with observable task animations. Draft plans remain unconfirmed until the user selects **Confirm and save plan**. Continuing the conversation can replace a pending draft; cancellation never activates it. Acceptance saves checked plan versions and does not overwrite actual meal/activity records. The card then shows the version saved by that confirmation and View in Plans opens/highlights that plan by ID. Plans reads the current database version using the same overview component; older chat cards remain explicitly historical.

A message with an uncertain network outcome is retried using the same request ID. A turn that the database marks as failed can be explicitly retried as a new request. After generation, acceptance or cancellation, the UI retains the successful server receipt and refreshes database facts. A failed refresh does not turn a confirmed save into an unknown outcome. New draft receipts invalidate older pending cards locally; replaying an accepted response preserves newer pending drafts. Chat shows the latest 60 turns and proposals.

**Today** executes one local day: see training and meals, start or resume a workout, explicitly mark completion, and record actual intake, movement, body, sleep and energy. **Plans** arranges a Monday–Sunday week: inspect training and meals together, create drafts for the selected date, edit or schedule plans, and access routines, daily nutrition goals and shopping. **Journal** reviews one month: calendar, plan completion, actual training and food records, body trends and selected-day details. Plans retain versioned editing and **Adjust with coach**; actual records remain separate. A manual form's Save button is its confirmation; there is no second approval dialog. Manual text edits clear obsolete structured content in the new version while older snapshots remain available.

Today shows actual nutrient intake against a daily goal after its actionable agenda. Plans show the saved goal as a planning reference, without loading daily intake. Completion correction is an explicit action inside saved-plan management; the weekly overview does not double as a daily checklist. Journal keeps prescribed completion metrics distinct from actual logs, loads the selected month's workout sessions with pagination, and summarizes same-month body measurements. Rewards remain capped at one check-in and one activity grant per UTC day. The old four Chat shortcut buttons are removed. Voice transcription, photo estimates/image questions, customizable companions/task motion and body review are implemented; details are in the linked feature contracts. Physical-device media acceptance, professionally reviewed movement media, guest AI, payments and account export/deletion remain pending. Dated verification sections below are historical checkpoints; the newest checkpoint governs current status.

## Code layout

| Location | Responsibility |
| --- | --- |
| `package.json` -> `expo-router/entry` | Active application entry; `App.tsx` and `index.ts` are compatibility shims |
| `src/app/_layout.tsx` | Session provider, safe area and protected authenticated routes |
| `src/app/(main)/` | Chat at `/`, plus `/today`, `/plans` and `/journal` |
| `src/features/coach/` | Conversation, retry state and explicit proposal review/confirmation |
| `src/features/Workspace.tsx` | Retained manual plans, records, history and check-ins |
| `src/features/Auth.tsx` | Email registration and sign-in |
| `src/components/`, `src/theme.ts` | Reusable UI and the existing Form A palette |
| `src/lib/coach.ts` | Edge Function invocation and coach read/accept/reject calls |
| `src/lib/api.ts`, `src/lib/supabase.ts`, `src/lib/session.tsx` | Manual-record API, public Supabase client and real session lifecycle |
| `../shared/coach.ts` | Shared public TypeScript contracts, imported as types by the mobile app |

Provider logic and secrets belong in `../backend/supabase/functions/coach/`, never in the mobile bundle. The shared contract includes conversation turns, proposals, structured plans, trusted before snapshots and expected plan versions. Backend validation and SQL constraints enforce these contracts.

## Verification

```powershell
npm run lint
npm run typecheck
npm test
npx expo export --platform all
```

`npm test` runs every `tests/*.test.mjs` file through Node's test runner:

- `database.test.mjs`: existing manual-record ownership, immutable history, conflict detection, retry behavior and reward rules in PGlite.
- `coach-database.test.mjs`: isolated drafts, explicit and atomic acceptance, stale-version conflicts, idempotent retries, request limits, draft replacement and separation from actual records in PGlite.
- `coach-history.test.mjs`: server-receipt preservation across failed refresh, superseded drafts, replay ordering and non-proposal replies.
- `coach-provider.test.mjs`: actual server request/response modules with synthetic network responses, including schema validation, trusted target/version handling and safe upstream failures.

Lint, TypeScript, the automated tests and web/iOS/Android JavaScript export passed for this slice on October 9, 2026. These checks do not establish live provider availability, Supabase email delivery, recommendation quality, native behavior or signed device builds. Record actual cloud and device verification separately in `../../ACTION_LOG.md`.

## Devices and builds

Expo Go may be used with a compatible SDK for development. For signed builds, connect an Expo/EAS account, choose permanent bundle identifiers, configure Apple/Google signing, then use the preview profile in `eas.json`. The development-client profile also requires installing `expo-dev-client`. EAS and store accounts are not configured by this source file. JavaScript export does not establish a successful native build.

## Release hardening

The October 9, 2026 read-only `npm audit --json` reports **28 affected package entries: 18 high and 10 moderate**, up from the prior 22 (15 high, 7 moderate). Counts include dependent packages and are not counts of distinct vulnerabilities. The six newly present affected entries are `expo-router`, `query-string`, `decode-uri-component`, `@react-native/metro-config`, `react-native-reanimated` and `react-native-worklets`.

The Router chain currently uses `query-string@7.1.3` -> `decode-uri-component@0.2.2`; the latter's [malformed-input denial-of-service advisory](https://github.com/advisories/GHSA-vcc3-ghjq-m6fr) is fixed in 0.5.0, outside the current dependency range. Audit suggests Router 58, outside this SDK 57 setup. Prefer an SDK-compatible upstream fix, or evaluate a narrowly scoped override with URL/deep-link and all-platform validation before adopting it. Existing Metro/configuration chains through `braces`, `node-forge` and `uuid` also remain unresolved.

Do not run `npm audit fix --force` or downgrade Expo/React Native/animation packages merely to reduce the count. Audit currently suggests incompatible Expo 44 / React Native 0.72 and older animation packages for some propagated findings. The installed Expo 57 compatibility map selects Reanimated 4.5.1 and Worklets 0.10.1. Review upstream fixes and exposure, retain the lockfile, and rerun lint, typecheck, tests, exports and device checks for a deliberate compatible dependency update. No dependency fix is claimed by this audit or by successful JavaScript export.

The October 9 overview follow-up passed 50 Node test results, lint/typecheck and all-platform exports. A real synthetic adjustment saved version 3 (12/20 minutes) and opened the matching current overview in Plans. Desktop interaction and a 390 x 844 same-site iframe visual check were performed; iframe click automation was unavailable, so native or mobile touch validation is not claimed.

## Language, onboarding and wellness views

The device primary language selects simplified Chinese or English, with English fallback. expo-localization observes native/device language; web also listens for language changes. You → Language overrides or restores device selection. Stored user/AI content remains in its original language. Native per-app language configuration and SecureStore guest drafts still require device testing.

Onboarding saves optional preferences to wellness_profiles only after the user selects Save. Guest steps preserve a local draft; signing in to an account with completed preferences discards a leftover guest draft without overwriting that account. Profile context is isolated by account and informs the server coach. You can edit preferences and the coach name later.

Plans groups movement, food and sleep. Sleep has an optional user-selected target and one actual record per wake-up date. Structured plan items support explicit done/partial/skipped states and correction; current-version completion counts done/total only. Previous-version progress is retained. Unstructured plans show no invented percentage. Journal combines a Monday-first month grid, selected-day records and recent three plans. Meals/activities use local timestamp dates; legacy check-ins are explicitly labeled UTC. No automatic matching of logs to plans is performed.

Additional tests: locale.test.mjs, journal-data.test.mjs and wellness-database.test.mjs cover language resolution, calendar/progress semantics, RLS/RPCs and full-month pagination across DST. The current suite passes 82 results. See next-session handoff for the complete remaining scope and live verification.

Onboarding now uses only single/multiple-choice cards, with skip and unknown states. The canonical option values remain readable to the existing coach backend and independent of UI locale. Existing custom values stay visible until explicitly changed. Coach naming and optional custom details are separate Settings editors using single-field profile patches. `onboarding-options.test.mjs` covers exclusivity, unknown-versus-none, aliases, legacy/custom values and selection changes. Web guest selection/review/refresh recovery was verified; authenticated profile editing and native devices remain separate acceptance checks.

## iPhone / Pixel layout studio

Open `/device-preview.html` on the running Expo web server (current isolated preview: `http://localhost:8082/device-preview.html`). The shell embeds the actual app and switches between two documented reference viewports without reloading answers. Toggle safe-area / margin guides; the frame scales to the right-side panel. It is a layout preview, not an iOS/Android emulator. Native safe areas continue to come from the operating system. See `docs/eddie/mobile-device-preview.md`.

Onboarding now uses one-question deck cards and a single 360-degree bedtime/wake ring; both platforms use the same implementation. Food catalog source importers and local SQLite databases live in `health-app/data/food-catalog`, `health-app/data/dishes`, and `health-app/data/chain-menus`. Bulk nutrition is not bundled into the mobile JS application.

## Movement library and manual plans

Plans → Movement → + Movement plan now opens a searchable, bilingual 60-exercise library with equipment/muscle filters, form cues and editable prescriptions. The same references appear in AI drafts and saved plan details. Save is explicit and retains revision history; browsing/estimating never creates activity logs. MET estimates require matching conditions, an adult reference-age confirmation, weight and duration; weight is not persisted. See exercise data contract.

metro.config.js extends Expo defaults with the two sibling shared/runtime-catalog directories; restart Metro after configuration/catalog changes. Device Studio remains http://localhost:8082/device-preview.html with iPhone/Pixel reference frames.

## Separate native projects

Android source now lives in `android/` (Kotlin/Gradle), and iOS source in `ios/` (Swift/Xcode). Both run the shared `src/` application and shared contracts. `npm run android` / `npm run ios` now compile and open the native app; `npm run start:android` / `npm run start:ios` retain Metro/client launch. See platform setup for regeneration, explicit EAS profiles, provisional identifiers and verified limits. This supersedes the earlier Devices and builds wording about absent native identifiers. Native source generation and JavaScript exports are not signed native builds.

## Exercise demonstrations (2026-10-11)

Plans → Movement → + Movement plan opens the 60-entry movement library. Each entry includes an original illustration and Demo / Muscles / Guide tabs. Motion can be paused or explored using static positions; 19 muscle groups appear on front/back diagrams. The same guide is available for versioned catalog references in manual and AI plans. These are simplified diagrams, not professionally validated technique videos. See exercise data and visual contract.

The shared iOS/Android renderer uses Expo-compatible react-native-svg 15.15.4. Run npm ci after updating; rebuild existing native development clients so the new native module is linked. iOS Pod installation and device builds still require the macOS build workflow.


## Daily plans and progress (2026-10-11)

Plans now starts with a compact date dashboard showing movements, known planned minutes, meal count and individual meals. Manage plans to edit, explicitly schedule, delete from active plans or inspect history. Home meals have editable ingredients/steps; external meals have restaurant notes without preparation steps. Original notes and legacy prose survive versioned editing. Today is the execution checklist; Journal distinguishes explicit completion, prescribed load/cardio totals and meal participation from actual activity/meal logs. Chat starts as a compact auto-growing bar with a shared-draft full-screen editor. Exercise playback has refined illustrations, smoother transitions and half-speed controls.

Vibe5 migration **20261011215613_plan_dashboard_meals_schedule** is deployed. Synthetic live transaction checks passed and rolled back completely; no test rows were retained. Final verification: 194 automated JS/SQL tests, TypeScript, lint and iOS/Android/Web JavaScript export passed. Real browser layout/interaction checks are documented separately from static synthetic component screenshots. Physical phones, signed builds and native keyboard/accessibility/frame-rate checks remain unverified. See daily plan behavior, data contracts and evidence. This section supersedes older descriptions of Plans/Today/Journal above; no Git commit or push was made this turn.


## iOS Liquid Glass (2026-10-11)

iOS uses native system tabs and targeted regular-glass controls for the profile entry, compact composer, date actions and Done controls. Main routes and shared iOS/Android plan behavior stay the same; content cards, recipes, Journal and long-form editing remain solid. The current design reference is Apple's WWDC26 / 27-release direction, implemented with available iOS 26+ APIs and readable older-runtime fallbacks. Reduce Transparency, Increase Contrast and Reduce Motion are respected in custom surfaces.

The dependency is `expo-glass-effect ~57.0.4` for Expo SDK 57. Update dependencies and rebuild native development clients; Metro reload does not link a new native module. Windows users can use EAS cloud builds with its macOS/Xcode iOS builders for native dependencies, compilation and signing, without owning a Mac; local macOS/Xcode is an alternative. Native builds and physical-device verification remain unperformed in this increment. Device Studio's iPhone rendering is a CSS approximation; Pixel and Android retain their current styling. The project remains configured for light appearance. See design sources, implementation boundaries and verification.

Final integrated checks passed: 194/194 JS/SQL tests, TypeScript, Expo lint and iOS/Android/Web JavaScript exports. Browser checks confirmed phone widths without horizontal overflow, four-tab navigation, read-only preferences, composer growth/shrinkage and unsent draft preservation across tabs, full-screen input and device-preview switching. The pre-existing reload-time MutationObserver error and auth-lock deprecation notice remain; no additional errors appeared during those interactions. These checks do not validate native compiled binaries, actual system glass, physical-device safe areas/keyboards or OS accessibility behavior.


## Theme, companion, recent insights and photo estimates (2026-10-11)

This section supersedes earlier light-only, static-companion and unfinished photo-UI descriptions. The app provides system/light/dark appearance; Android Material 3 Expressive-inspired surfaces and iOS targeted glass; per-page settings; safe chat typography and observable pending animation; explicitly saved companion shape/palette/name; six bilingual sleep articles; and compact Today insights from complete recent actual records. The iPhone/Pixel Device Studio remains a browser layout preview.

Nineteen edited dish identities have original images in onboarding, the gallery and exactly matched meal details. This is not a cloud-deployed 10,000-recipe collection. See experience requirements, final checks and screenshots and image provenance/catalog status.

Meal entry includes camera/system-picker selection, bounded JPEG preparation, per-photo consent, uncertain-result handling, editable estimate fields and explicit confirmation. Analysis uses food-photo; confirmed saves use log_photo_meal with provenance. Selection does not upload and analysis does not save a meal. An analysis retry is an explicit new request; save retries keep one record ID. Following explicit approval, Vibe5 migration 20261011234823_food_photo_estimates and food-photo version 1 ACTIVE are deployed, with all four remote source files matching expected source. Manual entry remains available.

The real-provider smoke test used one original generated chana image. The returned 400–700 kcal range and 520 kcal point estimate populated editable fields; changing kcal to 500 then cancelling left meal count unchanged at 1. No test meal was saved. This verifies one image-analysis/edit/cancel flow, not nutritional accuracy. Save confirmation/retry/duplicate rejection were separately verified with synthetic authenticated rows in a rolled-back cloud transaction.

New native dependencies include expo-system-ui, expo-navigation-bar, expo-image-picker and expo-image-manipulator alongside existing glass/SVG modules. Install lockfile dependencies and rebuild native development clients; JavaScript reload/export does not link new native modules. Camera usage strings and microphonePermission:false are configured; photo analysis does not record audio. See the platform workflow.

Final checks passed: 259 JS/SQL results, TypeScript, Expo lint and Android/iOS/Web JS export after the final compact Today/navigation patches. iPhone/Pixel browser checks confirmed no horizontal overflow, appearance and outer-shell switching, full sleep article, 19-image gallery, companion preview and draft preservation; System appearance was restored. The prior MutationObserver diagnostic is unresolved; no new navigation error appeared after style flattening. Signed native builds, physical permissions/orientation, OS theme/glass, keyboard/safe-area and accessibility checks remain pending. No commit or push was made this turn.


## Routines and live workouts (2026-10-12)

Plans and Today can prepare a workout from explicitly selected movement items or open reusable routines. The /workout route supports routine creation/edit/start/removal, preparation of a one-off workout, and a controlled live session with warm-up/working sets, load/reps or timed values, manual completion, rest adjustments, pause/resume, compact return navigation and explicit finish review. Existing original exercise demonstrations, muscle maps and technique guides remain available within the session.

WorkoutProvider stores one active draft per account in AsyncStorage; timestamp projection handles suspended rendering, serialized writes protect recovery, and sign-in changes isolate state. Explicit pause stops elapsed accumulation. Rest belongs to session time but is excluded from movement time; entered timed-set seconds are separate and are not added twice. The active limit is four hours; finish accepts up to 30 days of wall time for paused recovery. No Notifications module or closed-app rest alarm is implemented.

Offline or unknown final-save results retain the same frozen session UUID/payload for explicit retry. Confirmed save produces one activity summary and an immutable session without automatically changing routine or plan completion. Journal shows recent saved sessions and actual sets (currently at most 20), separate from existing planned-work progress. MET estimates are optional, condition-matched and limited to tracked movement; missing references or body mass never become measured calories or zero.

Shared types/validation/summary live in ../shared/workout.ts; client orchestration is in src/lib/workout-engine.ts, workout-context.tsx and workouts-api.ts. Vibe5 migration 20261012072340_workout_routines_sessions is deployed after explicit approval. Independent live synthetic checks covered source/routine ownership, versions, partial finish, retry and cross-day pause, then rolled back with baseline activity/meal/user counts unchanged. iPhone/Pixel browser checks covered live sets/rest/pause/reload recovery, guides, optional energy, invalid input blocking and review; the test draft was discarded without saving a cloud workout. Final automated tests passed 306 results; full TypeScript, full-project ESLint (zero warnings/errors) and Android/iOS/Web JavaScript export all passed. See full workflow, bounds, sources, screenshots and final verification. Native signed builds and physical keyboard/accessibility/background acceptance are separate pending checks.


## Nutrition, body records and Chat media (2026-10-12)

The shared app now includes daily energy/macronutrient targets, a source-aware food diary and Canadian Nutrition Facts, catalog/barcode lookup, quantified home recipes, manual/Chat meal editing, shopping and dated body measurements/BMI. Chat adds an explicit body-update review action, compact media accessories, record/stop/transcript review before Send, optional device reply speech, image questions, font preferences and activity states. Voice is not full-duplex Realtime. See feature flows, contracts, source coverage and limitations and Claude Code + Codex workflow.

The integrated verification checkpoint is 433 passing tests plus one new custom-food retry regression (434 results across those runs), complete ESLint/TypeScript success and Android/iOS/Web JavaScript export success. The integration owner is refreshing export after the last fix and finishing browser interaction checks. Native microphone/camera/speech permissions, lifecycle and physical-device acceptance remain unverified; new Expo native modules require rebuilding an existing development client.

If Device Studio is blank after integrating these files, verify all imported modules exist and inspect Metro's bundle error before changing layout. The observed missing food-search/media module failure was resolved by completing installation and restarting the 8082 server with a cleared cache; actual iPhone Today and Pixel Plan views rendered again. Keep the server's checkout/port aligned with the source under review. Final server, cloud, Git and AOCI status is in the session handoff.


## Daily execution, weekly planning and monthly review (2026-10-12)

This checkpoint supersedes the earlier duplicated Today/Plans daily-dashboard layout. Today starts with this local day's training and meals, explicit completion and workout continuation, then recorded nutrition progress. Daily food search starts in record mode; goal editing belongs in Plans. Plans show a Monday–Sunday training/meal overview and selected-day drafts, followed by routine, daily-target and shopping tools. Planning food search starts in add-to-plan mode; the two save intentions remain explicit. The target is a daily reference, not seven independent weekday targets, and selected dates do not create recurring schedules.

Saved-plan management retains an explicit Correct completion records action; ordinary weekly item details emphasize editing and link today's items to Today. Sleep targets and education stay in planning, while Today and the selected Journal date provide sleep recording. Legacy Journal meal/activity shortcuts redirect to the Today record flow; existing nutrition target/shopping links remain compatible.

Journal presents the month selector, compact completion/actual-record highlights, calendar, body trends and monthly training, then selected-day details. All use the selected month. Actual working-set volume and tracked cardio are separate from prescribed completion metrics and are not added again to activity minutes. Weight, waist and BMI retain unknowns; within each date, the latest non-null measured value is used, and change needs two measured dates in that month. No month-external height or weight is borrowed for BMI. See daily/week/month behavior and verification.

Final integrated evidence: 474/474 tests passed (366 top-level; zero failures/skips), and Android/iOS/Web JavaScript exports passed after the completion-correction fix. Final TypeScript and standard full Expo lint passed after that fix. Browser checks verified the iPhone weekly date switch and a new meal draft prefilled with the selected 2026-10-21 date, cancelled without saving; Pixel Today rendered; Journal switched to the previous month and back. The final preview shows the current week in Pixel. No console errors were captured in this final browser session; earlier unresolved diagnostics are not claimed fixed. This slice adds no database migration, cloud deployment or native dependency. Physical-device and signed-build acceptance remains separate. AOCI closure and Git publication require their own final receipts.

## Device-feedback fixes — source checkpoint (2026-10-22)

The device-feedback report documents System appearance, dated compact plan review/rest days, kg/lbs and saved-load defaults, onboarding-based eligible workout energy, exact linked workout completion, Mark eaten, source-backed meal facts, target suggestions and bundled visuals. It supersedes older descriptions of manual-only themes and workout finish leaving all plan progress unchanged.

The new linked-workout completion RPC must be deployed before distributing this mobile source; the report gives the migration and Coach rollout order. The expanded source checkpoint passes 868 tests, typecheck, lint and all-platform no-bytecode export; the historical828 run predates the100-recipe follow-up. These changes have not yet been distributed in a signed native build. Existing Expo Updates remains disabled, so publishing Git or backend functions alone does not update the installed app.

## Set feedback and confirmed adjustments — source update (2026-11-25)

Active workout sets expose effort/pain feedback. Saved feedback is distinct from a pending owner-scoped device retry. For light/heavy completed working sets, the user enters an available weight, reviews its per-dumbbell/barbell-total/machine meaning, then confirms the exact next working set. Completed rows and original plans are unchanged. Only completed, confirmed and saved actuals can supply later load evidence. Pain can be recorded without falsely completing a set. See the behavior and data contract.

Preferences → Privacy adds optional product action analytics, initially off. Feedback/workout receipts and successful adjustment confirmations trigger best-effort delivery without blocking training; synthetic preview stays local. The analytics contract describes the three events and private-data exclusions. Backend migration/function rollout and a new mobile distribution are required before these source changes are available to installed users.

## Approved PDF interface — source update (2026-12-02)

The latest exploration, collectibles and check-in history follow-up unifies the movement catalog and favourites under Explore, replaces the duplicate weekly summary, adds the treasure-chest milestone path and enamel badge tray, and provides monthly saved check-in history. Today and ForMe remove notification icons; reminder settings remain available. The preceding header and check-in update introduced the actual launcher icon, persistent check-in and automatic training covers without playback overlays.

The PDF implementation record supersedes the earlier visual direction: time-aware mist/cream/navy surfaces, plan-aware cardio/strength/rest animation, quieter tab content, private device favorites, saved-workout milestones and five initial training questions. The Muse and motion follow-up replaces the original dumbbell with original abstract geometry and aligns ForMe's entry, header and composer with the user's boards. Optional health storage and automatic AI health context are separate, default-off choices. Existing nutrition features remain available without an expanded nutrition scope.

ForMe drafts now open in a centered manual/AI editor. Edited acceptance requires migration `20261202190416_coach_editable_proposal.sql` and the matching Coach bundle **before** publishing this client. The editor contract covers ownership, versions, consent checks, cancellation, retry and atomic saves. Preview uses explicit canned replies and memory-only saves; it is not a live AI integration test. No additional native dependencies were introduced. Source checks and web screenshots do not replace signed-build, physical keyboard, accessibility or motion-performance acceptance.
