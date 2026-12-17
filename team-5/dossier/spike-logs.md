# Spike logs

> Prepared on 3 and 4 December 2026 for Team 5's final submission. Compiled after the fact from the repository record at commit `9d42e45`, with AI assistance (Claude Code). It describes what the files in this submission show; it is not a record written at the time.

Dossier index

## What this log is

A spike is a short, bounded investigation done to answer a technical or design question before or while committing to a direction. This log covers Forme, Team 5's fitness and nutrition app with an AI coach.

The team did not keep a separate spike log during the term. These entries were compiled afterwards from the action log (the team's running work record), the team's design, test and evaluation records, and the git history. Each entry names its evidence. Those records stay in the team repository and are not part of this zip; code is linked directly.

- **Dates.** Each date is the one written in the cited record, or the git author date where marked "git history". All are in 2026.
- **Evidence levels.** The records separate four states: implemented in source, deployed to the hosted backend (the team's online database and server functions), checked on a physical device, and not built or not verified. Entries keep them apart. AI tests used synthetic (made-up) people and plans.
- **Not entered.** A local-only demo of Gym Buddy, an earlier name of Forme (13 October, git history), is not reproduced in this submission, so it has no entry. The [opportunity tree](opportunity-tree/opportunity-link-tree.md) (22 October) proposes six assumption tests and states that no results were collected. Two bug diagnoses are linked here rather than entered: the confirmation-link repair (21 October) and the Android label clipping (16 November).

Related: [system-map.md](system-map.md), [service-blueprint.md](service-blueprint.md), [risk-analysis.md](risk-analysis.md).

## Summary

Terms are explained in the entries below.

| # | Recorded date | Question | Outcome |
| --- | --- | --- | --- |
| 1 | 24 Sep | Does Sketch 0 give the person control? | No. Sketch 1 built; nobody tested yet. |
| 2 | 4 Oct | Can the app reuse the onboarding prototype? | Plan: reuse the intent, rebuild the screens. No timings recorded. |
| 3 | 4 to 9 Oct | Which stack and hosting fit the demo? | Expo app, hosted backend, server-only AI key. |
| 4 | 9 Oct | Can an AI draft wait for confirmation? | Yes, in a live synthetic run. |
| 5 | 9 Oct | Can 10,000 dishes carry real nutrition? | No. Dish names carry none. |
| 6 | 21 Oct | How does the coach handle 55 simulated users? | 51/55, then 55/55 after fixes. |
| 7 | 22 Oct | Why did Reminders flash? What proves delivery? | A registration loop. One notification seen on an iPhone. |
| 8 | 23 Nov | Can the grader's passes be trusted? | Wrong on 6 of 6 probes. |
| 9 | 24 Nov | Does stating what a weight means help? | Clearer weights, fewer automatic passes. |
| 10 | 25 Nov, 3 Dec | Where should usage data live? | In the team's database. Outside export disabled. |
| 11 | 3 Dec | What is wrong with photo questions? | Four source findings. Prototyped first. |
| 12 | 3 Dec | What does watch support take? | Two native watch apps. The phone keeps the account. |
| 13 | 3 Dec | Can advisories be cleared on Expo 57? | Yes: 18 to zero, no forced upgrade. |
| 14 | 3 Dec | Why did the signed Watch build fail? | A time constant overflowed an integer. Fixed. |

## Entries

### 1. Sketch 0 and user control

- **Recorded date:** 24 September.
- **Question:** Does the first demo give the person the control the strategy promises?
- **What was tried:** A source review of Sketch 0, then a second scripted prototype.
- **What was found:** Sketch 0 redraws the plan as soon as the readiness or sleep input changes. It has no pending proposal, reject or undo.
- **Decision:** Build Sketch 1 around one proposed change the person can review, edit, apply or undo. Propose pass gates before recruiting, such as 4 of 5 unaided successes.
- **Evidence:** Sketch 1 protocol, verification, [Sketch 0](prototypes/sketch-0-gym-buddy/README.md).
- **Limits:** No participant sessions were run. Browser checks tested the software only.

### 2. Onboarding usability prototype

- **Recorded date:** 4 October (git history); reuse assessed in a plan dated 4 to 9 October.
- **Question:** The prototype is built to time onboarding, the set-up questions for a new user. Could the app reuse it?
- **What was tried:** A web prototype with a welcome screen, nine set-up steps and a results screen. A silent stopwatch starts at **Get Started** and the results screen shows the times.
- **What was found:** No timing results are recorded. The web screens needed adapting for native use, and the Google and Apple buttons only filled in example identities. The inspected branch's imports pointed to folders it did not contain, so it was not treated as buildable.
- **Decision:** The plan proposed a new app foundation with real sign-in, reusing the prototype's interaction intent and data types after review.
- **Evidence:** [Prototype source](prototypes/onboarding-usability-prototype/App.tsx), assessment, section 2.
- **Limits:** The source was read, not built. No timed sessions are recorded. The cited files do not record which parts were later reused.

### 3. Demo architecture and hosting

- **Recorded date:** 4 to 9 October.
- **Question:** Which stack and hosting fit a multi-user demo on an iPhone and an Android phone, with no Mac?
- **What was tried:** Reading the repository and official platform documentation.
- **What was found:** Supabase (the database and sign-in service) says its local development stack must not face outside traffic, so a plan to tunnel to a local copy was withdrawn. A new personal Google Play account needs 12 closed testers for 14 days before production access, so internal testing was the practical route.
- **Decision:** An Expo and React Native app (one codebase for iOS and Android), a hosted Supabase backend with row-level security (each account reaches only its own rows), cloud iOS builds, and a server-only AI key.
- **Evidence:** Implementation proposal, action log, 4 and 9 October.
- **Limits:** The 4 October assessment was reading only: nothing was built, run or deployed.

### 4. First AI coach slice

- **Recorded date:** 9 October.
- **Question:** Can a real model propose a plan change while nothing changes until the person confirms?
- **What was tried:** Three live turns with synthetic data, through a server function that stores each proposal and applies it only on confirmation.
- **What was found:** A pending adjustment left the stored plan at version 1. Confirming produced version 2, and history kept both. Actual records and the reward balance did not change.
- **Decision:** Keep AI output as a draft. In the final source the draft card offers **Open & edit** and **Cancel draft**, and the editor saves with **Confirm & save**.
- **Evidence:** Coach slice record, screenshot, [coach screens](../health-app/mobile/src/features/coach/).
- **Limits:** Deployed to the hosted backend and run in a web session. Signed phone builds were pending.

### 5. Food data sources

- **Recorded date:** 9 October.
- **Question:** Can the app reach a requested 10,000 dishes without inventing nutrition?
- **What was tried:** Importing Health Canada's Canadian Nutrient File 2026, building a dish-name catalogue from Wikidata, and capturing four restaurant chains' menus.
- **What was found:** The nutrient file gave 5,993 foods. The dish catalogue reached 16,036 names, 19 of them reviewed. A dish name verifies no calories, portion or allergy facts.
- **Decision:** Keep dish, recipe, menu item and nutrition value as separate objects. Missing values stay unknown, never zero.
- **Evidence:** Food data contract, dish catalogue.
- **Limits:** The 10,000 figure covers candidate names only. Datasets were local at this checkpoint.

### 6. Coach evaluation with simulated users

- **Recorded date:** 21 October.
- **Question:** How does the coach behave across simulated users, including safety and misuse cases?
- **What was tried:** 55 scripted scenarios on the real coach code and model, marked by a grader (a script with fixed pass rules). No plan was saved.
- **What was found:** The first run scored 51/55. Two failures were grader mistakes. Two were real: a lighter-session request returned no card to confirm, and a refused crash diet repeated the harmful calorie number. A fresh run after fixes passed 55/55.
- **Decision:** Fix both gaps. A newer message or relevant profile change now blocks confirming an older draft.
- **Evidence:** AI audit, test report, both in Chinese.
- **Limits:** Fixed scenarios, not a clinical review. Small changes after the 55/55 run were checked with targeted cases, not another full run. Fixes reached the hosted backend. The installed-app flow was not yet checked on a phone.

### 7. Reminder loop and proof of delivery

- **Recorded date:** 22 October.
- **Question:** Why did the Reminders page on an iPhone flash, and what proves a reminder arrived?
- **What was tried:** A test harness fed the old code one synthetic push-token event (the phone's notification address). Then one real notification was sent from the PC.
- **What was found:** One event caused eight registrations before the harness stopped the loop. The push service accepted the real notification and later reported it delivered, and a team member confirmed it appeared on the iPhone and later that the fixed build was stable.
- **Decision:** Ignore identical token events. Keep three states apart: accepted by the push service, handed to Apple or Google, and seen on the phone.
- **Evidence:** Demo notifications, action log, 22 October.
- **Limits:** One notification on one iPhone. Not every scheduled reminder or device was tested.

### 8. Grader trust at 240 cases

- **Recorded date:** 23 November.
- **Question:** Do the grader's passes mean good answers?
- **What was tried:** Six hand-built answers with known verdicts went to the grader. A run of 62 existing scenarios followed, then three fresh rounds of 240 English scenarios on the real model, the third training-only, each with 30 repeat runs.
- **What was found:** The grader matched 0 of 6: four wrong passes and two wrong fails. The 62-scenario run passed 60, with repeats 27/30. The 240-scenario rounds passed 230, 228 and 234, with repeats 30/30 each time. An AI-assisted read found faults that still passed, such as a "ten-minute" edit totalling 25 minutes.
- **Decision:** Leave the grader unchanged so the gap stays visible. Report passes as automatic checks, not quality. Prepare a trainer's review workbook.
- **Evidence:** [Calibration audit](../health-app/ai/evaluation/README.md), report, in Chinese, training-only round.
- **Limits:** The six probes were built to expose gaps; their result is not an error-rate estimate. The workbook's feedback cells are blank: no professional review is recorded. No real conversation, database or phone was tested.

### 9. Stating what a weight means

- **Recorded date:** 24 November.
- **Question:** Do plans improve if the coach must say what a weight means: per dumbbell, total, or machine setting?
- **What was tried:** The product change, then a replay of the same 240 + 30 training inputs with comparison rules frozen first.
- **What was found:** Free-weight items with a number and a stated basis rose from 75/128 to 119/119. Automatic passes fell from 234 to 226 of 240, and repeats from 30 to 28. Reuse of workout history was not measured.
- **Decision:** Keep the change and report the drop beside the gain. A suggested weight becomes a recorded one only when the person confirms it.
- **Evidence:** Evaluation results, load contract.
- **Limits:** The record claims no overall improvement and no trainer approval. The coach chose different exercises in the replay, so the two free-weight counts have different totals. In source at this checkpoint; deployed to the hosted backend on 2 December (action log).

### 10. Where usage data should live

- **Recorded date:** 25 November and 3 December.
- **Question:** Should usage events go to an outside analytics service or stay in the team's own database?
- **What was tried:** In November, source code, not deployed, that would send three fixed workout events from the server to PostHog (an outside analytics service). In December, a design keeping events in the team's database.
- **What was found:** In the first design, withdrawing consent could not erase events already exported. It sent no event at its checkpoint. The second was deployed to the hosted backend, where seven report queries ran, at first with no activity.
- **Decision:** Disable the person-level export to PostHog. Keep opt-in events in the team's database, with aggregate reports. The control reads **Allow product analytics** and starts off.
- **Evidence:** November design, December design.
- **Limits:** The reports started empty, so there are no usage findings.

### 11. Photo questions to the coach

- **Recorded date:** 3 December.
- **Question:** What is wrong with photo questions to the coach, and what flow should replace it?
- **What was tried:** A read-only source audit, then an isolated browser prototype. No real photo was uploaded.
- **What was found:** Four source findings. The normal Send did not carry the chosen photo. The server's photo function received no plan or chat history. A follow-up could appear above its photo answer. A photo reply could reach 6,000 characters while a chat draft allows 4,000.
- **Decision:** Prototype first: one attachment, one draft, one disclosed Send, replies in time order. The reviewed release lists a simpler photo question flow.
- **Evidence:** Photo AI audit, release record.
- **Limits:** Findings come from source, not a failure reproduced on a phone. Camera permissions were not tested on devices.

### 12. What watch support takes

- **Recorded date:** 3 December.
- **Question:** What does watch support take on each platform, before any native code is written?
- **What was tried:** Reading official Apple and Android documentation, searching the phone source for watch code, and prototyping watch screens in a browser.
- **What was found:** The search found no existing integration. Watch support means two native apps (Apple Watch and Wear OS, Google's watch system) plus phone integration, not a switch on a phone page.
- **Decision:** The phone keeps the account and cloud records; raw sensor data stays on the watch. The person uses **Send to watch**, then reviews and saves returned sets on the phone. **Auto count**, a wrist-motion repetition estimate, is opt-in, experimental and never completes a set by itself.
- **Evidence:** Proposal, in Chinese, implementation record, repetition estimates, [watch apps](../health-app/wearables/README.md).
- **Limits:** Unit tests and simulator or debug builds at this checkpoint. No physical watch was available: pairing, heart rate and counting accuracy were not checked.

### 13. Dependency advisories on Expo 57

- **Recorded date:** 3 December (earlier audit: 21 October).
- **Question:** Can known advisories (published warnings about flaws in libraries) be cleared without a forced major framework upgrade?
- **What was tried:** The compatible `npm audit fix`, two narrow version overrides, and an install-time adapter that refuses to patch source it does not recognise.
- **What was found:** In October, 21 findings from three advisories were kept: two libraries had no fixed version, and the third's fix was not yet shown compatible. On 3 December the audit went from 18 advisories to zero, and the app still bundled for Android, iOS and web.
- **Decision:** Stay on Expo 57. Do not use `npm audit fix --force`. Keep the overrides and adapter until a compatible Expo release.
- **Evidence:** Adapter decision, October audit, in Chinese, December record.
- **Limits:** A clean audit covers known advisories only, not all defects.

### 14. Apple Watch build failure

- **Recorded date:** 3 December.
- **Question:** Why did the first signed iPhone-and-Watch build fail when simulator builds and tests had passed?
- **What was tried:** Reading the device build error, then auditing the time fields in the watch code.
- **What was found:** A 30-day constant in milliseconds did not fit the default integer on the physical watch's architecture. Stored timestamps used the same width. Simulator and 64-bit tests had not covered it.
- **Decision:** Use explicit 64-bit integers for time fields. Add five regression tests and a physical-watch compile step to the automated checks.
- **Evidence:** Joint release record, action log, 3 December.
- **Limits:** The failed build was never submitted; its replacement reached the existing internal test groups. Pairing, sensors and counting on a real watch remain unverified.

## What the spikes changed

- A draft and a saved plan are separate, and only the person turns one into the other (entries 1 and 4).
- Unknown stays unknown: no invented nutrition for dish names (entry 5).
- A grader pass is an automatic check, not plan quality (entries 6 and 8).
- A measured drop is reported beside its gain (entry 9).
- "Accepted" is not "seen", and a simulator pass is not a device build (entries 7 and 14).
- Diagnose and prototype before changing the app (entries 11 and 12).
- Automatic help stays an estimate the person confirms (entries 9 and 12).
- Usage data stays in the team's own database, opt-in (entry 10).

## Sources

- Action log: dated entries from 19 September to 3 December 2026.
- The team's dated design, test and evaluation records named above, kept in the team repository. Some are in Chinese.
- [Evaluation harness](../health-app/ai/evaluation/): scenario sets, protocols and the grader calibration audit.
- [Prototypes](prototypes/), [Sketch 1](../health-app/frontend/sketch-1/) and the [opportunity tree](opportunity-tree/opportunity-link-tree.md).
- Dossier index and [README](../README.md): attribution and limits.
- Git history: author dates for Sketch 0, the onboarding prototype and the local-only demo.
