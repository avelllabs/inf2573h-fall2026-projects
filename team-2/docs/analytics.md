# PostHog connection and authentication

Bloom uses one official `posthog-js` client for pageviews and authenticated person profiles. Approved usability task events support the four tasks in the testing script. General SDK surveys, feature flags, click autocapture, and exception capture remain disabled. Readable session replay is enabled only for signed-in study participants who answered Yes on this browser. One custom API survey collects required end-of-study ratings from eligible participants as documented below. Funnels and dashboards can be configured in PostHog using these events.

## Connect the project

In PostHog project settings, find the **Project API key** and hosting region. This key is intended for browser use; never use a Personal API key.

Add these **Config** variables in the existing Vercel project's Production and intended Preview environments:

```text
NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN=<Project API key, normally phc_...>
NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
```

For an EU project, use `https://eu.i.posthog.com`. Use the ingestion host rather than the dashboard hostname. Both variables are required; otherwise analytics stays disabled and Bloom continues to work. Redeploy after saving public variables because their values are included at build time.

For local development, use the ignored `app/.env.local`. Keep project values out of tracked files. Cloud environment and Vercel configuration are separate.

## Authentication and identity

`BloomProvider` projects Supabase authentication into `authReady` and `authUser`, containing only the Auth UUID, email, and Google display name (`full_name`, falling back to `name`). It uses both restored sessions and `onAuthStateChange`, including metadata updates. A version guard prevents stale session initialization from overwriting newer authentication events. OAuth login, database tables, and RLS are unchanged.

The existing `Analytics` component observes this state across client navigation. Once Auth resolves, it identifies the UUID before sending account pageviews. Identification does not wait for garden data, and never uses the editable garden name. Repeated renders, token refreshes, and unchanged Auth metadata do not repeat identification. Changed email/name updates use the SDK's person-property update behavior.

On logout or account switching, the controller calls `posthog.reset(true)` before another visitor's events. This resets device and session identity as well. Explicit consent is preserved across resets because this SDK version clears it during reset. Opted-out visitors are not identified or tracked. The app has no separate analytics consent UI; this respects the existing SDK opt-in/out settings without granting new consent.

PostHog retains memory-only state with persistence disabled. `reuseAnonymousId: true` prevents adding a new anonymous alias to the same person on each reload. Signed-in UUIDs remain stable across visits, while pre-login and demo events remain anonymous and separate. Refreshing or starting another demo creates fresh anonymous state; identifying an account does not attach previous demo activity to that account.

## Data and privacy

- Pageviews include `page_path`, `session_mode` (`signed_out`, `demo`, or `account`), necessary SDK identity properties, and basic browser/device metadata.
- Authenticated profiles contain `email`, `name`, and the boolean `study_participant`; the distinct ID is the Supabase Auth UUID, never the email address.
- URLs omit queries and fragments; idea detail paths become `/garden/:idea`, and unknown routes become `/other`. Demo pageviews use virtual analytics URLs: Home is `/demo`, other pages are `/demo/new`, `/demo/garden`, and so on, with idea details redacted to `/demo/garden/:idea`. These paths appear in Activity URL/Screen, `$current_url`, `$pathname`, and `page_path`; actual browser routes remain unchanged. Account pageviews keep their usual paths. Historical events retain their original URLs.
- The event sanitizer allows `$pageview`, `$identify`, `$set`, the explicitly listed task events below, the restricted survey events documented below, and recorder snapshots for eligible participants. Ordinary pageview/task/survey events still exclude participant-authored content, extra person properties, OAuth parameters, referrers, passwords, access tokens, and refresh tokens. Recorder snapshots intentionally contain visible participant-authored content as disclosed below.

### Readable study session replay

Replay starts only after an authenticated participant has a local `study_participant=true` answer and analytics is allowed. Returning participants with that browser marker resume recording; older accounts without it do not record. Non-participants, signed-out visitors, and demo visitors do not record. The official recorder is bundled in a Next.js chunk and uses the existing no-external SDK singleton. Remote project configuration is fetched as JSON for replay; feature flag evaluation, external dependency scripts, native surveys, and other products remain disabled.

The study owner has confirmed that participants understand the study team can review their content. Replays therefore include the normal interface, visible ideas/steps/notes/transcriptions, displayed account details, and ordinary form inputs. The sign-in notice and first-use participant question explicitly disclose this scope and account linkage. Standard rendering attributes, inline stylesheets, CSS classes, and SVG geometry are retained so the replay reproduces Bloom's layout. This change applies only to future snapshots: previously masked text and stripped styling cannot be recovered.

Passwords are still masked, hidden/file inputs and images/video/audio/canvas/iframes/embedded objects remain blocked, and explicitly private regions (`data-replay-private` or `ph-mask`) remain text-masked. `replay-privacy.ts` removes credential-named attributes and strips queries/fragments from DOM URL attributes while preserving SVG drawing references and stylesheet paths. Console logs, network headers and request/response bodies remain disabled. Page URLs still use redacted route patterns. Replays reconstruct Bloom's DOM interactions; they do not record the microphone, uploaded media files, or the device screen outside Bloom.

The sanitizer accepts the recorder's snapshot protocol only while its distinct ID matches the eligible account. Recording stops before resetting Auth identity, and asynchronous recorder loading rechecks account and consent. The project records 100% of these eligible sessions with no minimum-duration threshold, console capture off, network bodies/headers off, and a 30-day retention setting. Existing SDK opt-out remains respected.

In PostHog, open Session replay, select the study period and participant cohort, and exclude internal/test users for formal results. For your own QA account, temporarily turn off that exclusion. Recordings may take time to process. Automated tests inspect decompressed real SDK snapshots and reconstruct them with the real rrweb player to verify readable layout and content, while rejecting password/hidden-input/auth URL secrets, with mocked ingestion; confirm a real recording in the live project after deployment before treating collection as verified.

## Automated validation

From `app/`:

```bash
npm test
npm run test:analytics
npm run test:browser
npm run lint
npx --no-install tsc --noEmit
npm run build
```

Unit tests cover identity deduplication, metadata projection, resets, consent preservation, successful-save confirmation, and event/property sanitization. Browser tests use the real Supabase and PostHog SDKs with fake authentication responses and intercepted ingestion. They cover OAuth callback handling, restored sessions, refresh, navigation, logout/re-login, direct account switching, stale garden reads, metadata updates, and outgoing event identity/privacy. Task browser tests exercise cloud save failure/retry, the full progress/completion loop, refresh deduplication, opted-out task actions, and mocked speech success/errors without sending transcripts. Existing tests cover anonymous/demo use and unavailable analytics. Automation simulates a human browser because the SDK filters automated browsers.

These tests do not perform real Google authentication, prove ingestion into the live project, or verify the Persons dashboard.

## Verify in the live PostHog dashboard

1. Deploy with the public variables configured. Open Bloom in a normal browser with analytics allowed and blocking extensions disabled for the test.
2. Sign in with Google. In **Supabase → Authentication → Users**, copy the user's UUID. Do not copy session tokens.
3. Open the intended US PostHog project (currently project `654090`), then **Activity → Live/Events**. Find `$identify` followed by `$pageview`; both should use that UUID. Person properties should include the Google email and display name. OAuth codes and tokens must be absent.
4. Open **People and groups → Persons** (the label may be **People**). Search by UUID or email, clear restrictive filters, and allow ingestion time. Open the person and confirm `email`, `name`, and their pageview activity. Existing anonymous events do not become identified retroactively.
5. Refresh Bloom, then navigate to Materials and Growing. Confirm new pageviews use the same UUID and appear under the same person. A reload sends an identification event; client navigation should not repeatedly identify unchanged users.
6. Sign out. Confirm subsequent sign-in page/demo events have a fresh anonymous distinct ID. Sign back into the same Google account and confirm the original UUID is used again.
7. Sign out and choose a different Google account. Confirm a second person with that account's Supabase UUID and properties. Events after switching must use the second UUID without merging the two people.
8. For a signed-in participant who answered Yes on this browser, open **Session replay** after interacting with Bloom. Confirm their UUID, readable interface/content, preserved styling, masked passwords, and blocked media using synthetic content. After logout/demo or an account switch, recordings must stop or belong to a fresh session for the next eligible UUID. Turn off the internal-user exclusion temporarily when testing your own team account. Non-participants must not produce recordings.

Only mark live identification as verified after seeing the real `$identify` event and person profile. Dashboard access and a real participant login are required for that final confirmation.


## Usability task event reference

All task events use the existing SDK, identified UUID, and consent state. Every event includes `session_mode` (`account` or `demo`). Task properties are strictly allowlisted per event; IDs must be opaque UUIDs. No title, note, step text, reminder date, audio, transcript, arbitrary error message, or participant email is included in task properties. Existing identified person properties retain the explicitly requested Google name/email.

| Event | Meaning | Additional properties |
| --- | --- | --- |
| `idea_created` | A newly planted idea is saved | `idea_id`, `input_method` (`text`/`voice`), `has_first_step`, `has_reminder` |
| `step_created` | A first or subsequent step is saved | `idea_id`, `step_id`, `step_source` (`you`/`bloom`), `has_reminder` |
| `reminder_saved` | A nonempty new/changed reminder is saved | `idea_id`, `step_id` |
| `step_completed` | A step changes from open to done and is saved | `idea_id`, `step_id` |
| `idea_completed` | An idea is marked bloomed and saved | `idea_id` |
| `idea_opened` | An existing idea detail page is visited | `idea_id`, `idea_status` |
| `garden_viewed` | The Garden page is visited | None |
| `voice_started` | Browser speech recognition actually starts | `voice_context` (`idea`/`step`/`voice_memo`) |
| `voice_transcription_completed` | First nonempty final recognition result in an attempt | `voice_context` |
| `voice_failed` | Recognition fails, excluding intentional aborts | `voice_context`, allowlisted `error_type` |
| `voice_memo_saved` | A recorded material's file and metadata are saved | `material_id`, optional `idea_id` |

Cloud mutation events emit only after Supabase confirms the matching snapshot. Failed saves emit no success; retry confirms matching queued actions once. Rapid changes can be coalesced; creation summaries reflect the confirmed snapshot. Demo mutation events confirm in memory and are labeled `demo`, not durable cloud saves. Loading existing data, importing sample data, or refreshing does not replay creation/completion events. Visiting pages again can emit new visit events. Closing/reloading before a successful confirmation discards pending intents; analytics is best-effort, not a durable audit log. Changed snapshots that never persist do not count as success. Event timing includes the cloud-save delay.

`input_method=voice` means the idea form received app-provided speech text before saving, even if subsequently edited. Keyboard dictation cannot be distinguished from typing. Recognition attempts for an idea and subsequent creation can be analyzed within the same person/session, but unsaved voice attempts have no `idea_id`. `voice_context=voice_memo` describes the recorder's transcription service, not audio recording start; a successful audio save is represented separately by `voice_memo_saved`. Unsupported browsers hide voice typing controls, so absence of a start event is not proof the participant did not look for the microphone.

## Prepare the usability dashboard without participant emails

Participant emails are not required for instrumentation or dashboard creation. Do not automatically label every new account as a research participant. Participants identify themselves instead: the first time an account signs in on a device, the tutorial can't be skipped, and its last slide asks "Are you taking part in Bloom's usability test?" (Yes / No). "Start planting" stays disabled until they answer. The answer is sent once as the boolean person property `study_participant` on the Supabase UUID. Nothing else about the answer, and no new event property, is sent. Replaying the tutorial from Settings and the demo tutorial stay skippable and don't ask. Analytics failures or opt-outs never block finishing the tutorial.

Create a cohort **Bloom study participants** with the person property `study_participant` = `true`. It's self-reported and the production URL is public, so keep the internal-user exclusion, filter by the scheduled testing dates and `session_mode=account`, and check the cohort has exactly the expected people. Accounts created before this change have no value. If someone answers wrongly, edit the property on their Person in PostHog. The moderator still maps each participant's UUID to `P01`–`P05` in the study notes. The tutorial adds a few seconds before Task 1, so start the Task 1 timer after it closes.

1. In Activity/Live, use a synthetic test idea to verify the event sequence and properties after deployment. Confirm no content or tokens appear. A failed save must not produce mutation success until Retry save succeeds.
2. Create a dashboard named **Bloom usability round 1**. Apply the **Bloom study participants** cohort, testing date range, `session_mode=account`, and internal-user exclusion to each insight.
3. For Task 1, count unique users of `idea_created` with both `has_first_step=true` and `has_reminder=true`. The three initial mutation events come from the same save; this summary is a direct completion signal. An optional ordered funnel is `idea_created` → `step_created` → `reminder_saved`, holding `idea_id` constant.
4. For Task 2, use `voice_started` → `voice_transcription_completed` → `idea_created`, filter voice events to `voice_context=idea` and creation to `input_method=voice`, and use a 30-minute conversion window. Analyze voice errors separately. Do not hold `idea_id` constant for this funnel because it does not exist before saving. A memo saved on Materials is a different outcome (`voice_memo_saved`), not a planted idea.
5. For Task 3, use `step_completed` → `step_created`, holding `idea_id` constant. For Task 4, inspect `idea_completed`, `garden_viewed`, and an `idea_opened` with `idea_status=bloomed`; only the idea events can share `idea_id`. Use an unordered funnel or individual timelines: rapid navigation can precede the completion event while its cloud save is still in flight. Inspect individual timelines to verify it was the intended bookshelf idea.
6. Keep moderator-recorded start/end times, assistance, ease scores, and quotes in the note template. These events do not infer task numbers or unassisted success. Funnel time measures instrumented event intervals, not time since the moderator finished reading the task.

Use a separate fresh Google account/garden for each participant. Clearing browser storage does not clear the Supabase garden. Tasks 1, 3, and 4 must retain the same garden. Exclude demo activity from formal participant analyses unless the study explicitly uses it. Study session replay is limited to eligible signed-in participants as described above.


## Sign-in page disclosure

The public landing page (`/`) explains Bloom and links to sign-in and the demo. The sign-in page (`/login`) shows only “By signing in, you agree to our Privacy Policy.” with a link to the public `/privacy` page. The policy discloses account storage, analytics, account-linked readable study replays and ordinary inputs, ratings, provider processing, browser storage, demo behavior, voice/optional AI processing, retention and deletion requests. It is informational sign-in agreement, with no new checkbox or changes to SDK consent preferences. The first-use study question still discloses replay scope. The policy remains readable while a final survey is pending; returning to the app restores that unfinished required survey. The demo remains available as a compact secondary link. Contact is through the study facilitator; no unverified legal entity, contact email, provider region or deletion deadline is invented.


## End-of-study rating survey

PostHog survey **Bloom usability round 1 — Final feedback** (`01a146c1-3d20-0000-c866-b0af505e8fb9`) is an API survey with a custom accessible Bloom dialog. The general SDK survey engine remains disabled; no external survey script or second PostHog instance is enabled. Study replay is separately controlled as described above.

The three English numeric questions use 1–7, with higher scores always more positive:

1. Overall experience: Very poor → Excellent.
2. Interest in using Bloom again: Not at all interested → Extremely interested.
3. Overall ease: Very difficult → Very easy.

These are custom study questions, not a validated SUS score or an NPS question. All three ratings are required to send a response; the dialog has no Skip button and Escape does not dismiss it. There is no free-text question.

### Display and identity

New tutorial answers also save the boolean to `bloom:v1:study-participant:<Auth UUID>` locally. Only signed-in participants who answered Yes on this browser after this version, with analytics allowed, are eligible. Existing PostHog-only participation values are not downloaded into the browser: older test accounts should use a fresh browser session and complete the first-use tutorial to test the flow. Replaying the tutorial from Settings still does not ask again. Demo and No-answer accounts never receive the survey. Internal team accounts can test the flow, but study dashboard filters exclude their events.

The flow starts when the participant clicks **Bloom it** after **Mark as bloomed** and the reflection form. The corresponding cloud save must succeed; no success is inferred from a failed save. No Garden visit or flower reopening is required. Bloom checks `/api/surveys/` using the public project token and opens the dialog with no deliberate timer when the configured survey is running. Save and availability requests can still add network latency. Stopping/ending or archiving the survey in PostHog prevents new popups after the availability check. API failures do not block the app. A dialog already open is not remotely revoked.

Eligibility/progress is scoped by Auth UUID; logout or account switching removes the current dialog. Progress is tab-scoped and restores an unfinished dialog on refresh in that tab. A local per-survey/per-account sent marker prevents automatically showing it again after submission on the same browser. Legacy dismissed markers no longer count as completion. Closing the tab/browser or clearing storage cannot be prevented. Only that marker and the participation choice persist; rating answers are not stored locally. Another browser/device can submit again, so review participant UUIDs when analyzing the five-person study.

### Response privacy and verification

The existing client sends the native `survey shown` and `survey sent` events. The sanitizer retains compatibility with historical `survey dismissed` events, but the current dialog cannot emit them. The sanitizer permits only this survey ID, its fixed name/questions, an opaque submission UUID, account mode, and three integer answers from 1–7. It constructs the current question-ID response fields and legacy indexed fields for PostHog compatibility. Unknown surveys, missing/invalid answers, demo responses, arbitrary fields, tokens, and free text are rejected. The submission event reuses its submission UUID for SDK event deduplication. SDK delivery remains best-effort: accepting a capture does not prove durable ingestion. Survey collection is disclosed both on the sign-in page and in the dialog.

Use PostHog Surveys → this survey → Results/Responses to inspect ratings. For formal analysis, apply the study cohort and internal-user exclusion. The moderator still records assistance, task timing, ease after each task, and quotes separately. Do not interpret the final overall-ease question as an individual-task ease score.

Automated tests intercept survey availability and ingestion. They verify delayed cloud confirmation, mobile layout, single submission, required answers, Escape prevention, unfinished-survey refresh, paused/unavailable surveys, opt-out/non-participant handling, and account switching. They do not create real survey responses or establish live ingestion; verify with a consenting real tester after deployment. Keep `study-survey-config.ts` question IDs synchronized if changing the PostHog questions. Pause the survey in PostHog when the study ends.

## AI traces and evaluation (separate from the usability study)

Bloom's AI jobs are traced server-side with PostHog LLM analytics, apart from the usability events above. The usability dashboard and funnels never include `$ai_*` events, and the `Bloom AI quality` dashboard includes nothing else. The full requirements, content boundary, dataset and review process are in [`app/evals/ai/PRD.md`](../app/evals/ai/PRD.md).

- **One trace per AI task.** `/api/suggest` (`feature: suggest_step`) and `/api/breakdown` (`feature: breakdown`) each send one `$ai_trace`, plus a `$ai_generation` for the Gemini call. Each connector tool call to `/api/mcp` sends one `$ai_trace` with a `$ai_span` (`feature: mcp_tool`). Traces are sent after the response (`after()`), never change an answer, and never create or update person profiles.
- **Metadata on every trace:**
  - `feature`, `prompt_version`, `$ai_model`, `$ai_latency`, tokens;
  - `source` (`gemini` or `rules`), with `fallback_reason` when the rules answered, and `$ai_is_error`;
  - `app_platform` (`web`, `ios-native` or `mcp-connector`) and `deploy_env` (`production`, `preview` or `development`). The live dashboard filters to `production`;
  - yes/no format checks (`check_*`, `check_passed`).
- **Content only for synthetic evals.** Ideas, steps, prompts and model replies are attached only when the request carries the server-only `AI_EVAL_SECRET` (sent by `app/evals/ai/run.ts`), and are marked `bloom_synthetic: true` with `eval_run_id`. Real people's traces are metadata-only. Connector traces record tool names, argument names and outcomes, never values or garden content. No audio, transcripts or credentials are ever traced.
- **Linking.** Suggest and breakdown traces use a random id and are not linked to any person. Connector traces use the account's Supabase id as the distinct id, with person processing off.
- **Native app.** The iPhone app sends no usability events and stays out of the study funnels. Its AI requests are traced as `app_platform: ios-native`.

Test with `npm test` (`tests/ai-trace.test.ts`). Run an evaluation with `AI_EVAL_SECRET=... npx tsx evals/ai/run.ts --runs 3` from `app/`. Set `BLOOM_AI_TRACES=off` to turn tracing off.
