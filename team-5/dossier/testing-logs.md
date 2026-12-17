# Testing logs

> Prepared on 4 December 2026 for Team 5's final submission. Compiled after the fact from the repository record at commit `9d42e45`, with AI assistance (Claude Code). It summarises the records; it is not a record written at the time.

[Dossier index](README.md)

Forme is Team 5's fitness and nutrition app with an AI coach. This log lists how the team tested it and what each check showed. All dates are 2026. Test profiles, plans, meals and photos were synthetic (made up); the records report no real health data used in testing.

Related: [eval-results.md](eval-results.md) (AI coach evaluation in detail), [risk-analysis.md](risk-analysis.md), [spike-logs.md](spike-logs.md).

## Kinds of testing

**Automated tests.** [`health-app/mobile/tests/`](../health-app/mobile/tests/) holds 155 test files run by Node's built-in test runner. They cover:

- accounts: sign-in storage, confirmation links, account isolation, export and deletion;
- the AI coach: drafts that wait for confirmation, plan versions and conflicts, retries, request limits, context freshness and the evaluation scenarios;
- meals, nutrition, body measurements, photo questions and food photos;
- workouts, loads, set feedback, milestones and the watch connection;
- onboarding, health-privacy choices, reminders, analytics and screen interactions.

Database tests run the real migrations in an embedded PostgreSQL (PGlite). Coach and photo tests replace the AI provider with synthetic responses. Passing tests show source behaviour, not phone behaviour.

**Checks against the hosted backend.** After a deployment, scripted checks with synthetic accounts ran inside a transaction that is rolled back; unauthenticated requests were checked for refusal (HTTP 401); deployed function files were compared with the source.

**Interface audits.** Source review plus a local browser preview at phone widths. The records state that this is not Android or iOS acceptance.

**Checks on physical devices.** Few: a reminder seen on an iPhone, a sign-in after the confirmation fix, and feedback from using the app on a phone.

**Test releases.** Signed builds sent to Apple TestFlight and Google Play internal testing, checked before upload. A delivered build is not a device acceptance test.

## Log

Counts from different runs overlap and must not be added together.

| Date | What was checked | Where it ran | Result as recorded | Follow-up |
| --- | --- | --- | --- | --- |
| 24 Sep | Sketch 1 prototype (one proposed change the person can review, edit, apply or undo) | Browser preview (headless, local) | Software checks passed. "No real user sessions have run." | Session protocol written for five participants; not run. |
| 9 Oct | First AI coach slice: a draft must not change the plan until confirmed | Hosted backend, signed-in browser session | Three live synthetic turns. While the draft was pending the plan stayed at version 1; confirming produced version 2. Unauthenticated request returned 401. | Draft-and-confirm kept as the rule for all AI output. |
| 21 Oct | Coach functional test: 55 synthetic scenarios (planning, adjusting, health questions, safety, off-topic, prompt injection) with a real model and an automatic grader | Local, real model; nothing saved | First run 51/55. Two were grader mistakes (regraded 53/55, no new model calls). Two real gaps fixed. Fresh full run 55/55. 16 AI-related test files: 212/212. | Later small changes checked with 4/4 and 2/2 targeted runs, not another full run. Not a clinical review. |
| 21 Oct | Interface audit (touch targets, wheel input, labels, primary actions) | Browser preview | Defects fixed; 101 focused tests passed. | Screen readers, large OS fonts and keyboards on phones not checked. |
| 21 Oct | Sign-in confirmation link fix: links sent the phone to localhost | Hosted backend; physical phone (user report) | Hosted setting changed. Three synthetic requests each returned 303 to `vibe5://sign-in/` with `otp_expired` (expected for an invalid token). The account holder then reported being able to sign in on the phone. | Fresh confirmation email on a new build still to be checked. |
| 22 Oct (UTC) | Second interface review before a build | Local tests, browser preview | Full suite 789/789; focused UI run 39/39. | Physical iOS/Android acceptance "not complete". |
| 22 Oct | Fixes from feedback on a real phone (slow coach, theme, dense plans) | Local; real model for the coach smoke test | Initial full suite 828/828; real-provider smoke 6/6; final integrated suite 868/868. | No cloud change or device acceptance at that checkpoint. |
| 22 Oct | Reminders screen flashing on iPhone; first real notification | Local harness, hosted backend, physical iPhone | Harness reproduced eight registrations from one token event; loop fixed. One notification was confirmed visible on the iPhone. Suite 968/968. | Fixed iOS 0.3.1 (12) installed; Reminders confirmed stable. Not every scheduled reminder tested. |
| 22 Oct | Live-demo verification for the 23 October presentation | Local, browser preview, hosted backend | 915 tests passed. Browser walkthrough: 1/12 sets saved, 11 kept unfinished. Hosted rollback check passed; unauthenticated Coach 401. Real-model demo cases 4/5, then 2/2 after a fix. | Rehearsal on the demo phone. |
| 16 Nov | Coach restored after the AI key expired | Hosted configuration; local synthetic request | Replacement key worked; a synthetic request returned a workout proposal in about 14.9 seconds. | Retry on the phone pending. |
| 16 Nov | Android build 0.3.1 (9) | Test release (Google Play internal) | Typecheck and lint passed; 968/968; package signatures verified; available to internal testers. | Install and use on a phone pending. |
| 16 Nov | Android text clipping ("Man" shown as "Ma", "27" as "2") | Local Android resource build | Native theme fix. 68/68 onboarding and wheel tests; resource build successful. No device or emulator was available. | Needs a new Android build and a check on the reporting phone. |
| 23 Nov | Coach evaluation and grader check | Local, real model; nothing saved | Six deliberate probes: grader gave 4 false positives (accepted answers that should fail) and 2 false negatives. 240 English scenarios + 30 repeats: automatic grader 228/240, repeats 30/30. Training-only rerun: 234/240, repeats 30/30. | Automatic rules only. Trainer feedback fields left blank; human review pending. |
| 2 Dec | Signed test packages and backend deployment | Local tests; hosted backend; test release | Full suite 1,275/1,275; 66 database and server-function privacy/analytics checks. Hosted rollback check left zero objects in 11 fixture categories; unauthenticated Coach 401. iOS 0.3.1 (14) reached TestFlight on 2 Dec; Android 0.3.1 (11) reached internal testing on 3 Dec. | Physical installation unverified. |
| 3 Dec | Security and privacy source audit | Local | 85 focused synthetic tests passed (45 privacy/account, 40 Coach/SQL). | "Not a production security certification." |
| 3 Dec | Privacy enforcement and encrypted recovery | Local | Full suite 1,376/1,376; npm audit zero known vulnerabilities; 30 migrations validated on synthetic data with nothing left behind. | Native storage, sharing and backup need installed-build checks. |
| 3 Dec | Hosted privacy and security check | Hosted backend | All 46 public/private tables have row-level security; six unauthenticated requests returned 401; 44 deployed files matched source; no data left for the six synthetic owners. | Does not replace device acceptance. |
| 3 Dec | Photo AI audit | Local tests, browser prototype | 28 focused tests passed. Four source findings, e.g. ordinary Send did not carry the selected photo. | Camera permissions and image formats on real phones untested. |
| 3 Dec | Reviewed native release, then review of that release | Test release | iOS 0.3.1 (15) and Android 0.3.1 (12) delivered. Review then found two defects: onboarding skipped the optional gender question, and Train could hide its screen when an existing plan was being edited. Fixed; 1,382 tests. Corrected iOS 16 and Android 13 delivered. | Camera, microphone, sharing and performance on devices remain. |
| 3 Dec | One-question-per-card onboarding | Local, browser preview | Full suite 1,420/1,420. 33 browser checks at 390 px light and 320 px dark, no page errors. | Phone keyboard, VoiceOver/TalkBack and touch not checked. |
| 3 Dec | Watch apps | Automated tests and hosted CI; test release | Wear OS 23/23 unit tests. Signed iOS build 17 failed to compile for the physical watch: a 30-day millisecond constant did not fit the watch's integer size. Fixed; all 30 Apple Watch tests passed and CI compiled both simulator and physical-watch targets. Build 17 was never submitted. | Pairing, sensors and repetition accuracy need real watches. |
| 3 Dec | Final phone and watch test release | Local tests; test release | Frozen source passed **1,462/1,462** mobile tests, TypeScript and lint. Android phone 14 and Wear OS 15 available to internal testers; iOS 18 with the Watch app in all three internal TestFlight groups. | Final automated count on record. No physical-device acceptance claimed. |

## What was not tested

As the records state:

- **No user sessions.** The Sketch 1 protocol was written, but "No participants have been tested". The [risk analysis](risk-analysis.md) lists research with real users as open work.
- **No acceptance pass on physical devices for the December builds.** Camera, microphone, sharing, secure recovery, notifications, performance and watch pairing and sensors were not checked on installed builds.
- **Several fixes were never confirmed on the reporting device**, including the Android text clipping and a fresh confirmation email on a new build.
- **The coach evaluation was graded by rules, not people.** In six constructed probes the grader accepted four answers that should fail and rejected two that should pass ([grader audit](../health-app/ai/evaluation/README.md)). The trainer feedback fields are blank. No clinical or professional review.
- **Hosted checks used synthetic accounts.** No penetration test or compliance certification.

## How to run the automated tests

From `health-app/mobile`, after `npm ci`:

```
npm test
npm run lint
npm run typecheck
```

- `npm test` runs `node --test tests/*.test.mjs` (see [package.json](../health-app/mobile/package.json)). No AI key, hosted backend or network is needed.
- `npm run typecheck` needs the Expo-generated `expo-env.d.ts` file, which is not committed. One record notes a first clean run failed without it.
- `npm run coach:eval` is different: it calls the real model and needs a server key in the local shell. It is not part of `npm test`.

## Records summarised

All dated 2026; the records themselves are not in this submission.

- Sketch 1 protocol and verification, 24 September; AI coach slice, 9 October
- AI coach test report and AI quality audit, 21 October (in Chinese)
- Interface audit and email confirmation repair, 21 October
- Interface review, device-feedback fixes and demo notifications, 22 October
- Live-demo verification and release, 23 October
- Android release and Android text clipping, 16 November
- AI coach evaluation, 23 November (partly in Chinese)
- Test release, 2 December
- Security slide evidence, privacy and analytics record, photo AI audit, reviewed native release, and phone and watch test release, 3 December
- The team's action log, entries from 22 October to 3 December
- [Mobile app README](../health-app/mobile/README.md) and [backend README](../health-app/backend/README.md)
