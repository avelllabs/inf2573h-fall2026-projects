# FridgePal team design logbook

**Period covered:** September 24–November 3, 2026 (recorded dates).

**Repository snapshot:** `main` at [`6647451`][main-snapshot], plus every remote branch and pull request available on October 15. Dates below refer to the recorded document, commit or merge, rather than an inferred meeting date.

**Purpose:** a shared record of how our product, interface, architecture and validation decisions developed. Individual course logbooks remain separate.

This logbook combines the supplied App Vision and Sketch Zero meeting notes with the repository's strategy documents, implementation history and PR descriptions. The Granola transcript could not be retrieved during preparation; the saved meeting notes and the supplied summary are the meeting evidence used here. A feature in code establishes an implementation choice, while a plan or prototype establishes a direction to test. Neither establishes that users benefited.

**Status terms:** **On main** means present in the audited source snapshot; **Historical** means an earlier direction that changed; **Branch experiment** means work outside main; **Open** means the decision or validation remains unresolved. Reasons are drawn from the sources. Where the history records a change without explaining why the team chose it, that limit is stated.

**October 18 update:** D27–D31 record the supplied usability, diary-study and presentation summary. The meeting and session dates were not supplied. The repository audit and tables below retain their October 15 snapshot; this update does not re-audit later implementation. The complete supplied notes are saved in [the meeting record](meeting-notes/usability-diary-and-midpoint-pitch.md).

**October 21 update:** D32–D38 record the supplied pitch-positioning, control-map and demo-planning summary, preserved in [the meeting record](meeting-notes/pitch-positioning-control-map-and-demo.md). The meeting date is unconfirmed; its reference to “tomorrow (Tuesday, 20th October)” suggests October 19. This addition retains the October 15 implementation audit and distinguishes later presentation decisions from verified product changes.

**November 3 update:** D39–D42 record the supplied demo-feedback summary in [the meeting record](meeting-notes/demo-feedback-review.md). The meeting date was not supplied. These entries record a direction, proposals and assignments, without re-auditing implementation or verifying reported external details.

## Current direction at the snapshot

| Area | Current recorded direction | How it developed |
| --- | --- | --- |
| Core value | Help people notice food they have and decide what to use. | The broad food-waste goal became a visibility problem with a measurable, self-reported outcome. |
| Target user | People who cook at home, want to use groceries better, and lose track of food through busy schedules or poor visibility. | Household size was initially a scope limit, rather than the defining problem. |
| Core app | Fridge inventory, manual entry, reviewed scanning, recipes, accounts and persistence. | The October 9 V0 scope expanded the smaller Sketch Zero experiment. |
| Visual direction | Pixel fridge, illustrated food, freshness cues and the Sprout companion. | Full pixel art was retained; the earlier prototype's explicit “no mascot” direction changed. |
| Expiry | Editable estimates; main's visual freshness rule uses two days for “use soon.” | The meeting's final-20%-of-shelf-life proposal was never established as the current rule. |
| Scanning | Receipts and grocery photos go to Gemini through the `haul` function, followed by editable review. | This replaced on-device PaddleOCR and hosted Jev on October 15. |
| Engagement | XP, streaks, recipes, reminder email flows and native local-notification scheduling code. | These implement the earlier intention to bring users back; their effect on food use remains unvalidated. |
| Testing access | Disposable test profiles on main; browser adaptation on `main-web`. | Test users can start fresh, and their activity can be separated from ordinary usage. |
| Scope extensions | Household data structures exist on main; the shopping interface and store handoff remain on `shopping-list`. | Earlier exclusions did not prevent later implementation experiments. |
| Conversational alternative | `codex/whatsapp-prototype` adds a shared guest browser chat and dedicated demo fridge. | This is a separate interface experiment with explicit confirmation before changes, outside the integrated mobile baseline. |

## Decision history

### D01 · September 24: frame the project around food visibility and use

**Decision.** Start with a fridge inventory app that helps people see what they already have and use ingredients before they are forgotten. Manual inventory, receipt scanning and recipes were the initial feature ideas. The concept proposed a phased build because scanning and recipe matching depend on inventory data.

**Reason.** Losing track of food creates wasted purchases and missed chances to use it. The later meeting sharpened the value proposition to visibility and informed action. We did not establish a promise to eliminate food waste or force people to change their behaviour.

**Status.** The problem framing remains the product direction. The original semester schedule and suggested vendors were proposals, and later work selected different implementations.

**Evidence:** [initial concept commit][concept-commit]; [current concept document](../Strategy/fridge-app-concept.md); [meeting notes](meeting-notes/app-vision-and-sketch-zero.md).

### D02 · September 24–October 1: choose an evidence-linked opportunity

**Decision.** Use the opportunity solution tree to focus first on **O3: notice seldom-used food before it spoils**. The cheese pushed to the back and the forgotten half-brick of cottage cheese were the concrete stories behind that choice. Keep logging effort, notification effectiveness and recipe demand as assumptions to test.

**Reason.** The interview supported a visibility problem and an existing workaround of placing urgent food at the front. It did not establish that people want to maintain an app inventory, receive alerts or get recipe recommendations. The revised tree replaced a first-pass emphasis on logging effort with a quoted customer experience.

**Status.** The tree became the current synthesis source. The older `Strategy/synthesis.md` was explicitly archived on October 1. Two transcripts of the same recording count as one group interview; provisional speaker labels and disputed passages still need an audio check.

**Evidence:** [interview-based tree][tree-commit]; [archive decision][archive-commit]; [opportunity solution tree](../opportunity-solution-tree.md).

### D03 · September 24–28: use a North Star tied to food use

**Decision.** Track **weekly food items marked used before expiry** as the working North Star. The tree also asks for items saved per weekly active user and the percentage of logged items saved. Later prototype work added a separate save rate, `used / (used + tossed)`.

**Reason.** Logging items and opening alerts are inputs. The outcome we want is that people use food while they still intend to use it. A “used” mark gives us an observable proxy, while remaining self-reported.

**Status.** The metric language evolved to “items rescued per week.” The denominators and expiry requirement need reconciliation with the current implementation; see the open decisions below. Neither a rescue count nor the app's estimated dollar value proves that actual food waste fell.

**Evidence:** [tree][tree-commit]; [Sketch Zero spec][prototype-spec]; [analytics and growth](product/analytics-and-growth.md).

### D04 · Meeting notes committed September 28: define the first audience and boundaries

**Decision.** Start with money-conscious, food-motivated people who cook at home and want better fridge management. Include people who are already organized but forget items at the back, and people whose schedules keep them away from home. Initially focus on someone living alone or with one other person.

**Reason.** Motivation to use food makes downloading and maintaining the app plausible. Low visibility can affect organized and disorganized users. A fully shared fridge introduces ownership, coordination and competing updates.

**Status.** The initial MVP focused on visibility and expiry notifications. Recipes, freezer tracking and shared-household inventory were deferred. Recipes later entered V0, household infrastructure later appeared in code, and frozen-food estimates were added without a dedicated freezer inventory mode.

**Evidence:** [original meeting record][meeting-commit]; [target-user revision][persona-commit]; [October 9 scope][scope-commit].

### D05 · Meeting notes committed September 28: propose a proportional warning window

**Decision.** Initially propose “use soon” at the last **20% of an item's shelf life**, rather than a universal number of days. Flag that a short shelf life can produce too little time to act, and leave the exact threshold for refinement, potentially with AI assistance.

**Reason.** Different foods last for different lengths of time. The meeting's short-shelf-life example exposed a weakness in a percentage-only rule.

**Status.** Historical proposal, not a validated rule. The later prototype default and current main freshness code use **two days or fewer**. Native digest selection uses **one day or fewer**, while recipe urgency uses **three days or fewer**. No recorded study establishes these as the best thresholds or explains a final team resolution between them.

**Evidence:** [meeting record][meeting-commit]; [prototype spec][prototype-spec]; main's [freshness rule][freshness-code], [digest selection][nudges-code] and [recipe rules][recipes-code].

### D06 · September 28–October 1: separate individual sketches from a shared test

**Decision.** Each member should make an individual Sketch Zero on a personal branch, using the North Star and opportunity tree as prompt context. Then collaborate on one version before participant testing so the team can test consistent conditions. Store shared Markdown in `/docs`, which can also be opened as an Obsidian vault.

**Reason.** Individual sketches allow alternative approaches to surface, while one shared test version makes comparisons more meaningful. Branch work also makes collaboration visible for the course.

**Status.** The repository contains separate Expo and Figma Make prototypes. Their PRs remained open at the audit snapshot. The history establishes parallel explorations, but does not establish that every member completed a sketch or record a formal vote choosing the final baseline. Personal logbooks remain individual reading-and-contribution records; this shared file records team decisions.

**Evidence:** [meeting record][meeting-commit]; [prototype PR #1][pr1]; [Figma Make PR #2][pr2].

### D07 · Decisions dated September 29, implemented September 30–October 1: test visibility before building the service

**Decision.** Make `prototype-v0` a clickable Expo prototype with fake scenario data and no persistence. Follow **O3 → S1 → T1**: compare urgency-sorted shelves against category placement using the same food. Show urgent items on the top shelf and support quick add, used/tossed outcomes and partial-use tracking. Defer scanning, accounts, cloud sync, recipes and notifications in this sketch.

**Reason.** The team could test whether the screen helps people notice forgotten food without first completing every dependency of a working app. The spec prioritizes low effort and treats dates as adjustable estimates.

**Validation plan.** Build scenarios from participants' own fridge stories or photos. The spec proposes five participants and a pass criterion of at least four finding the at-risk item faster in the sorted view and saying what they would do. Also record add time and date trust. The hidden facilitator panel and console timing events support this comparison.

**Status.** Branch experiment, PR #1 open. The shipped scenario files are placeholders. The spec defines a test of expiry awareness, not proof of the North Star or reduced waste. The audited sources do not include completed participant results for T1.

**Evidence:** [spec and its dated decisions][prototype-spec]; [facilitator instructions and deviations][prototype-readme]; [PR #1][pr1].

### D08 · September 30: make the pixel fridge clearer and more compact

**Decision.** On `prototype-v0`, remove the decorative door to make more room for food. Remove the days badge from the card after a number could read as a quantity, and keep the estimate in the item sheet. Draw remaining amounts into sprites instead of separate bars. Stack cards for repeated purchases of the same food, preserving different estimates for each purchase.

**Reason.** These changes increase useful shelf space and reduce competing visual cues. Each purchase still needs its own identity so an older batch is visible alongside a newer one. Wilted and spotted sprites supplement freshness colours. Darker tile text and sprite contrast adjustments address recorded readability problems.

**Status.** Implemented in the prototype branch. Its README records deviations from the original visual guide, including the removed door, changed typography, stronger text contrast and two-step deletion for mistakes. Safe areas, a reachable Add button and a phone frame support mobile testing. These choices are prototype evidence, not proof that main adopted every detail.

**Evidence:** [amounts and stacks][stacks-commit]; [iPhone layout][phone-layout-commit]; [prototype deviation ledger][prototype-readme].

### D09 · October 1: explore a separate Figma Make direction

**Decision.** Keep the Figma Make export in `fridgepal-prototype/`, separate from the Expo experiment. This React/Vite prototype explores fridge/list views, adding food, item details, recipes, statistics, streaks and a companion character.

**Reason.** A separate directory and branch preserve an alternative interface for comparison without replacing the Expo testing prototype. The export uses illustrative interactions and local screen state; a scan animation is not a working receipt service.

**Status.** Branch experiment, PR #2 open. Later mobile code uses the FridgePal name and companion direction, but the history does not explicitly document how the team selected or combined the sketches. The earlier Expo spec's “no mascot” rule therefore belongs to that sketch, rather than the whole subsequent project.

**Evidence:** [Figma prototype commit][figma-commit]; [prototype source][figma-source]; [PR #2][pr2].

### D10 · October 8–9: isolate receipt processing and define measurable constraints

**Decision.** Develop receipt processing on `feature/receipt-OCR`, with an API-oriented contract and a standalone native demo. Keep OCR, row parsing, food identity, review and inventory confirmation as separate responsibilities. Set physical **iPhone 11** as the benchmark baseline, with a requested **3.0-second processing/result budget for 40 unique item types**, another **1.0 second for UI**, and **at least 95% detection accuracy**.

**Reason.** Receipt capture is useful only if it lowers inventory-entry effort and produces reviewable food candidates. Separating services lets the team compare local, server and hybrid approaches. Formal budgets make a working simulator demonstration distinguishable from performance acceptance.

**Status.** Historical engineering direction, retained on the feature branch. The documented interpretation of detection precision/recall still needed confirmation. A simulator run, a smaller receipt or a successful build did not satisfy the physical-device, 40-item or held-out quality gates.

**Evidence:** [API-first planning][ocr-plan-commit]; [device baseline][device-commit]; [feature-branch PRD][receipt-prd]; [backlog and acceptance limits][receipt-backlog].

### D11 · October 9–14: make the native scan path reproducible and recoverable

**Decision.** Build a real PaddleOCR v5 detector/recognizer demo with pinned models and native dependencies. Normalize orientation and large inputs before inference, preserve the original image, reuse image buffers, and offer cancellation, retry, rescan and editable results. Keep the standalone demo separate from existing inventory work.

**Reason.** The recorded large-image failure exposed a practical intake problem. A scan needs to handle ordinary phone photos without requiring a manual resize. Reproducible dependencies and model verification also matter when another team member builds the app.

**Status.** Implemented on `feature/receipt-OCR` and later copied into the mobile integration. The feature records simulator and parser measurements with explicit limits. Main subsequently removed this native stack. Its performance history remains useful engineering evidence, without establishing the original physical iPhone 11 acceptance targets.

**Evidence:** [native demo][native-demo-commit]; [image normalization][normalization-commit]; [demo behaviour and measurements][receipt-demo-readme].

### D12 · October 9: expand V0 from an experiment to a connected app

**Decision.** Define the next V0 around persisted fridge management, manual or reviewed receipt entry, recipes and authenticated users. Require stable inventory IDs, explicit save confirmation, usable failure/manual paths and isolation between users' data. Keep prices, receipt totals, spending analytics, meal plans and automatic inventory deduction outside this requested increment.

**Reason.** This creates a complete path from adding food to deciding what to cook, rather than stopping at a screen experiment. Recipes must identify which inventory entries they use; simply opening a recipe must not consume them.

**Status.** The October 9 document superseded the earlier recipe exclusion and proposed an October 12 evening checkpoint. That was a plan, not evidence of delivery by the deadline. Provider choices, category contracts and expiry semantics were still open in the original scope; later implementation resolved some of them and diverged from others.

**Evidence:** [original scope and milestone][scope-commit]; [current V0 document](product/v0-scope.md).

### D13 · October 10–14: keep receipt output inventory-focused and uncertainty visible

**Decision.** Filter purchase rows without turning discounts, departments, totals, payment lines or package-size digits into food or purchased quantities. Preserve duplicate purchases and unknown counts. Distinguish inventory instances, canonical food identities and branded products. Use local catalogue retrieval and bounded Jev choices for ambiguous identities, rather than allowing invented catalogue IDs or unsupported food names.

**Reason.** The parser comparisons found that retaining a purchase row does not guarantee the description or quantity is right. A price can help identify layout transiently without becoming an inventory field. Unknown information is more useful when review can resolve it than when the system silently guesses.

**Status.** Implemented and evaluated in the historical native pipeline. The feature compared Swift with invoice2data and beanbeaver, then ported selected structural ideas into Swift without adding either full parser runtime to the app. Reports separate development fixtures from unseen validation. The later Gemini path does not preserve all of these native contracts.

**Evidence:** [parser evaluation decision][parser-evaluation]; [line-filtering checkpoint][line-filtering]; [catalogue/review implementation][catalogue-commit].

### D14 · October 14: build the connected mobile baseline and revise onboarding

**Decision.** The `ios-v0` work adds a FridgeKeeper Expo app with Supabase auth, persisted inventory and Claude receipt scanning. The next FridgePal build wraps the native PaddleOCR demo as a local Expo module and initially offers a Claude/native comparison. A subsequent commit removes the Claude option and commits OCR models/OpenCV for fresh-clone builds.

**Reason.** The commits establish successive integration approaches and a reproducible native build. The history does not document a single comparative user study selecting one scanner. The app name, bundle identity and URL scheme distinguish FridgePal from the earlier FridgeKeeper build.

**Related data decisions.** The connected app adds household membership, item ownership/claims, outcome events and progression infrastructure. This goes beyond the early single-operator scope. Main contains schema/store support, but that alone does not establish a complete tested shared-fridge interface or household coordination model. Sign-in moves before onboarding, and onboarding is recorded once per account.

**Status.** These commits are ancestors of main; the native scanner and Claude route are historical. Supabase-backed inventory and account infrastructure remain in source.

**Evidence:** [FridgeKeeper baseline][ios-commit]; [FridgePal native integration][paddle-commit]; [on-device-only change][ondevice-commit]; [onboarding fixes][onboarding-commit]; [current inventory store][store-code].

### D15 · October 14–15: turn the playful direction into explicit progress feedback

**Decision.** Use Sprout, XP, levels, rescue quests, streaks, badges and cosmetic rewards to make returning and recording food use rewarding. Distinguish used, tossed, partly used and removed-for-a-mistake actions. Add a pixel flame for the streak, then make the badge tappable and indicate when today's rescue is still needed.

**Reason.** The meeting proposed Duolingo-style engagement, and later code makes that direction concrete. A streak needs an explanation of what preserves it. Recording a toss remains useful feedback; the current interface tells users that logging one loses no XP.

**Status.** Implemented on main. These mechanics and the mascot changed the earlier prototype's smaller, no-mascot scope. There is no linked participant evidence in the audited sources showing that rewards improve actual food use. Household support in the store is also insufficient evidence that the proposed leaderboard was fully delivered.

**Evidence:** [mobile baseline][ios-commit]; [gamification rules][gamification-code]; [pixel flame][flame-commit]; [streak explanation][streak-commit]; [toss and hold actions][hold-commit].

### D16 · October 14: restore the native review contract through hosted Jev

**Decision.** Connect the mobile capture flow to the existing native parser/catalogue/review logic and an authenticated Supabase Jev function. Keep provider credentials on the server, apply private quotas and validate bounded replies. Preserve a review screen before inventory confirmation, clear scan state after leaving, and cancel work at the available checkpoints.

**Reason.** PR #3 records that the app had bypassed the feature branch's review and guarded naming. Restoring the contract let uncertain rows reach review instead of treating raw recognition as a confirmed inventory item.

**Status.** PR #3 merged October 14, then the architecture was removed from main on October 15. Its evidence records 254 native tests with six intentional skips and zero failures, 12 mobile tests and 21 Edge tests, plus a bounded live integration replay. Those historical results establish the tested integration at that revision, not held-out receipt accuracy. Native counts could remain unknown even though the existing mobile review used a fallback quantity of `1`.

**Evidence:** [PR #3 and its validation limits][pr3]; [hosted review commit][jev-commit]; [historical hosted policy/readme][jev-readme].

### D17 · October 14: bring recipes into the use-food loop

**Decision.** Generate quick recipes with Gemini, keep six built-in recipes as a fallback, and retain a fallback model when the primary model is overloaded. Use the household's food, target meals of 20 minutes or less, reference real inventory items and rank by the number of items used. When urgent food exists, require a recipe to include an item with three days or fewer remaining.

**Reason.** This links noticing food to a feasible action for someone with limited time. The October 9 scope had already brought recipes into V0; implementation then selected a provider and added caching and bounded refreshes.

**Status.** On main. Recipe generation is separate from confirming what was cooked or used. The original requirement that opening a recipe not silently deduct inventory still applies. Recipe availability and ranking do not establish that participants need recommendations or that generated meals increased food use.

**Evidence:** [AI recipes][ai-recipes-commit]; [model fallback][model-fallback-commit]; [whole-fridge ranking][recipe-ranking-commit]; [current recipe function][recipes-code].

### D18 · October 14: support grocery photos and let users repair scan errors

**Decision.** Broaden “Scan a receipt” to **“Scan groceries.”** Initially run receipt OCR locally and send grocery photos to Gemini, with a switch to correct the guessed photo type. Add editable names, quantities and dates, a food-type picker, removal/exclusion and a way to add something the scan missed. Track rename, retype, add and remove corrections.

**Reason.** A receipt is not always available, and recognition can miss or misclassify food. Correcting the result before saving is part of the entry flow. Changing type resets the date estimate to its category default unless the date was already edited.

**Related estimate decision.** The photo prompt uses plain English food names, only applies freezer estimates to clearly frozen food and prefixes those names with “Frozen.” Longer fresh-meat/leftover estimates fall back to category defaults unless the name indicates preservation. This adds frozen-food handling to scanning, without establishing a separate freezer inventory product.

**Status.** The correction controls remain on main. The dual scanner and wrong-guess switch were removed the next day.

**Evidence:** [unified capture entry][grocery-scan-commit]; [frozen/perishable handling][photo-estimates-commit]; [user corrections][corrections-commit].

### D19 · October 14–15: measure the funnel and provide controlled re-engagement

**Decision.** Use PostHog for interaction events and Supabase records for funnel and email history. Track onboarding, scans, confirmation, corrections, recipes, restocking an existing food and account deletion. Add welcome, activation, first-rescue, milestone, weekly recap and inactivity email flows, with settings, unsubscribe and exit reasons.

**Reason.** The meeting identified that users may rarely open the app. The implementation makes re-engagement observable while offering controls over reminder emails. Restocking telemetry can reveal when another batch is added while older food remains.

**Status.** On main in code and documented as class-demo functionality. The growth document specifies email frequency limits and stopping after inactivity. Its app-first App Store acquisition strategy, social/community outreach, download/referral links and real-price savings remain plans. A household-oriented growth audience is broader than the original solo/one-other-person focus.

Native local digest scheduling also exists in source. The growth document still lists push notifications as a real-launch need; code inspection in this audit does not verify delivery of local notifications or a deployed remote-push service. The $4-per-item “saved” value is an estimate, and receipt spending remains outside the current inventory scope.

**Evidence:** [email preferences/recaps][email-commit]; [lifecycle funnel][growth-commit]; [analytics document](product/analytics-and-growth.md); [restocking event][restock-commit]; [native digest code][nudges-code].

### D20 · October 15: create fresh usability-test accounts and separate their analytics

**Decision.** Offer disposable anonymous test profiles that start with a blank account, require no Google/email identity, and can be erased before the next participant. Mark the profile visibly, tag PostHog events as test activity and exclude anonymous test profiles from the growth funnel.

**Reason.** A participant should encounter the initial experience rather than another tester's fridge or progress. Test activity should not inflate ordinary activation and retention numbers.

**Status.** On main. The code supports test setup and cleanup; it does not establish that usability sessions were completed or that deletion was reverified during this documentation audit.

**Evidence:** [test profile commit][test-profile-commit]; [test profile implementation][test-profile-code].

### D21 · October 14–15: add regression automation, then reduce it

**Decision.** First add native, mobile and hosted-review regression jobs, including pinned native build tooling and fixture fixes for the hosted Swift compiler. Then merge PR #5 to remove test execution from CI while retaining type/lint/dependency checks. Finally, the Gemini-only change removes the receipt-specific stack and its remaining workflow, leaving the mobile **App checks** workflow.

**Reason.** PR #3 aimed to make integration regressions reproducible. PR #5 explicitly requested narrower automated checks; its description does not establish a product or performance reason for removing the tests.

**Status.** Main currently runs mobile typecheck and lint. Historical receipt test totals are evidence about earlier revisions. The statement in PR #5 that receipt tests remained locally available describes that intermediate revision; the subsequent scanner-removal commit deleted them from main. They remain recoverable from history and the receipt branches.

**Evidence:** [regression automation][receipt-ci-commit]; [PR #3][pr3]; [PR #5][pr5]; [Gemini-only removal][gemini-only-commit]; [current App checks][checks-code].

### D22 · October 15: send every scan through Gemini

**Decision.** Route receipts and grocery photos through `haul`; Gemini returns the food candidates and image kind. Remove PaddleOCR, OpenCV, native receipt modules/demo, hosted Jev, review quotas and the old wrong-guess/uncertainty-flag path. Retain editable scan review and explicit inventory saving.

**Reason and tradeoff.** The resulting implementation has one remote scanning route and fewer native build dependencies. The commit records that simplification, but does not supply a comparative accuracy, latency or participant study proving it is better. Photos now leave the device for both receipt and grocery scans. The code does not persist images itself; that is not independent evidence of the provider's retention policy.

**Status.** On main. The endpoint requires a signed-in user and applies a 10-scan rolling-24-hour limit based on recorded scans; Quick add is the fallback. The source permits a quantity of `1` when uncertain and generates days-to-keep estimates. This differs from the original unknown-quantity/no-expiry-inference receipt contract, and the old fixed-choice Jev guards should not be described as current safeguards.

**Evidence:** [Gemini-only commit][gemini-only-commit]; [current scanner][scan-code]; [current haul function][haul-code]; [current V0 document](product/v0-scope.md).

### D23 · October 15: simplify language and add direct item actions

**Decision.** Standardize labels around “Good for / Good until,” “Use soon,” “Scan groceries,” “Nudges” for phone notifications and “Reminder emails” for email. Shorten errors and explain the next action. Keep source labels in normal case and let styling handle visual capitalization.

Add swipe navigation between fridge/recipes, pull to refresh, downward sheet dismissal and swipe removal in scan review. The final item interaction is **tap to edit; hold, slide and release for Used it / Tossed it**. Releasing elsewhere cancels. Tossing asks why, and screen-reader actions expose Used it and Tossed it.

**Reason.** Consistent words reduce competing names for one idea. Direct actions shorten routine updates, while explicit toss reasons make the event record more informative. The hold menu replaces the earlier popup/action-sheet implementation.

**Status.** On main at `6647451`. Source-level screen-reader support is recorded; this audit did not run a new accessibility or gesture usability study.

**Evidence:** [copy conventions][copy-commit]; [shorter wording][short-copy-commit]; [gesture additions][gestures-commit]; [final hold menu][hold-commit].

### D24 · October 15: make a separate browser build for remote testing

**Decision.** On `main-web`, adapt the Expo app for browser-based usability testing with a phone-sized frame, browser-compatible confirmations, Google redirect sign-in and a test-profile entry for participants without accounts. Skip the native notification onboarding step on web. Add CORS handling to the app-called functions and link an EAS Hosting project.

**Reason.** Participants can access the prototype remotely without installing the native app, while the browser needs different dialog, authentication and notification behaviour.

**Status.** Branch experiment, five commits beyond the audited main, including its merge. The branch configuration records `fridgepal.expo.app`; this audit did not verify that deployment live. Some shared CORS changes also reached main through the Gemini-only commit. Browser and native results should remain distinguishable in analytics.

**Evidence:** [web-testing adaptation][web-commit]; [web onboarding/CORS][web-onboarding-commit]; [hosting configuration][web-hosting-commit]; [branch integration][web-merge-commit].

### D25 · October 15: explore restocking and store handoff outside V0

**Decision.** On `shopping-list`, add a household shopping screen, checked items, removal, clearing completed items and an optional restock prompt after the last batch is used or tossed. The first version attempted an Instacart list API. The next revision removed that dependency and used remembered PC Express, Walmart or Instacart searches plus text sharing. The final revision guides users through items in an in-app browser and asks whether each was added before moving on.

**Reason.** The branch records that Instacart API access was unavailable to the team and that a public whole-cart handoff was not available for this implementation. Search links and a guided sequence allow a prototype handoff without claiming a completed retailer integration. The user still chooses, adds and checks out at the store.

**Status.** Branch experiment, three commits beyond main. This extends beyond the October 9 V0 exclusion of shopping lists. No checkout success, retail partnership or completed user validation is established by the commits.

**Evidence:** [initial shopping experiment][shopping-first-commit]; [search/share revision][shopping-search-commit]; [guided shopping revision][shopping-final-commit].

### D26 · October 15: explore shared inventory through a guest browser chat

**Decision.** Publish a separate branch for a WhatsApp-style browser interface where opening the demo link creates an anonymous Supabase guest and joins one shared conversation and dedicated demo fridge. Keep the interface branded FridgePal; it has no Meta/WhatsApp integration. Support listing food, adding one entry and marking a whole entry used. Require explicit quantity and best-by date for adds, and an actor-specific confirmation code before any inventory change.

**Reason.** The recorded implementation lets people try a conversational inventory flow without installing the app or completing a Google/email sign-in form. Exact confirmation codes, durable request IDs and membership checks separate interpreting a message from authorizing and saving a change. Narrow deterministic list/add/finished commands keep the core demonstration usable when the model cannot respond; other wording uses Gemini Flash-Lite.

**Status.** Branch experiment, PR #6 open, two unique commits beyond its shared history with main. The branch replaces an abandoned Meta webhook approach; that earlier approach is not a current integration. Photos, receipts, recipes, reminders and partial use remain excluded. PR #6 reports a deployed demo and live guest/history/confirmed-add-and-use checks, alongside synthetic/local automated checks. This documentation audit reviewed those reports without independently retesting the deployment. A working shared demo does not establish that chat is the preferred product interface or resolve ordinary household coordination.

**Evidence:** [shared guest chat commit][chat-commit]; [browser demo scope][chat-browser-readme]; [chat contracts and confirmation boundaries][chat-backend-readme]; [PR #6 and reported verification][pr6].

### D27 · Recorded October 18: use diary evidence to reduce the effort of keeping track

**Direction and evidence.** The supplied diary summary reports five participants over roughly a week, averaging three grocery or cooking occasions. Five of seven tossed items had been forgotten or kept for months; two of five participants knew an item had expired but left it; none consistently tracked fridge contents; three had meal plans fall through; and all five regularly ate leftovers. Shopping followed either planned meals or top-ups when staples ran out. Reported waste included butter/spreads, fruit, oats, yogurt and unfinished bulk purchases.

**Reason.** These observations reinforce D01–D02's visibility problem while exposing the effort needed to maintain an inventory. P4 discarded margarine and then needed butter for a recipe the next day, suggesting a connection between reminders and restocking. Jackie's participant found explaining diary decisions hardest, sometimes added forgotten entries at day's end, and most often forgot to record tossing food. Running out of milk while making coffee triggered a grocery reminder.

**Status.** Reported research findings, not a population estimate or proof that the app reduces waste. The summary's interpretation is that people would rather forget than maintain a tedious list. Building a grocery list and fridge inventory through one logging action is an opportunity to test, not an adopted or validated workflow.

**Evidence:** [diary findings and participant feedback](meeting-notes/usability-diary-and-midpoint-pitch.md#diary-study-findings).

### D28 · Recorded October 18: retain the playful direction and address inventory usability

**Findings.** James's participant lives with two roommates, shops and meal-preps regularly, liked the colours, illustrations, branding, Sprouts, XP and unlockable skins, and could imagine using the app for essentials. Receipt scanning correctly ignored a discount line in that session. The participant wanted dates visible on the main screen, found repeated expiry-counter taps tedious, did not understand “food rescue,” preferred manual entry for unfamiliar products and produce, and could not save edits. Partial milk use left the item unchanged, and the “item rescued” XP screen disappeared after about a second.

Jackie's participant lives alone and used HelloFresh that week. They understood “use soon,” liked the interactive gamification, and found scanning and recipes most useful. They could not find receipt scanning from the empty-fridge manual-add prompt, encountered competing entry points, could not save edits, saw a whole raspberry entry disappear after using half, and saw a manually added apple categorized as “Other.” They requested a history/calendar view and saved recipes with photos.

**Proposed response.** Consolidate add entry points; clarify the camera button and capture action; make edits save; resolve partial use through item details; show which item was affected and provide action/XP feedback; check the brief rescue screen against James's recording; allow recipe completion without ticking every step; use a calendar plus approximate-duration pills for expiry; and support correct manual categories through selection or a proposed Gemini classifier. The summary describes the hold-and-drag action as useful for whole items while leaving partial-use state unresolved.

**Status.** Reported usability observations and proposed fixes. Positive reactions support keeping the visual direction for further testing, but do not establish sustained use. The two partial-use failures differ and need reproduction. James is to send the full fix list and check the rescue recording; Junaid is assigned the receipt camera button/flow. No fixes are marked complete here. The presentation agreement in D29 defers prototype changes; the named camera task remains follow-up work without a confirmed pre-pitch delivery date.

**Evidence:** [James's findings](meeting-notes/usability-diary-and-midpoint-pitch.md#jamess-interview-findings); [Jackie's findings](meeting-notes/usability-diary-and-midpoint-pitch.md#jackies-interview-findings); [proposed UI fixes](meeting-notes/usability-diary-and-midpoint-pitch.md#quick-ui-fixes-short-term).

### D29 · Recorded October 18: lead the midpoint pitch with food use

**Decision.** Use **“Eat what you bring home”** as the tagline. Lead with saving food and reducing waste, with money as a secondary benefit and pride in not wasting food as the identity framing. Earlier versions were “Stop paying for food you throw away,” “Stop throwing away food you pay for,” and “Save food, save money, save the planet.” The first was considered punitive; leading with money was considered inaccurate because the app does not currently track monetary savings.

Follow the midpoint brief order: product and audience; need and evidence; value, including why AI, why now and alternatives; an approximately three-minute end-to-end live demo; measurement using items saved before expiry; then risks, ask and next steps. Explain AI's value in building the prototype, as requested by the brief, and remove the AI-in-product angle from the slides. D03's metric-definition questions remain open.

**Scope and alternatives.** Make no new prototype changes for the presentation; use the usability findings as next steps. Keep Pal Plus, HelloFresh integration, branded recipes and store discounts as possible answers if judges ask about monetization, rather than slide content or established business arrangements. Shared fridge was described as already added to the prototype for the monetization narrative, but should be presented as a next-step roadmap item.

**Status.** Recorded presentation decisions. D32 supersedes the tagline and refines the positioning; D36 records a later control-map requirement involving AI in the product, qualifying this entry’s earlier instruction to remove that angle. This entry does not verify revised slides, product changes or the brief independently.

**Evidence:** [slides discussion](meeting-notes/usability-diary-and-midpoint-pitch.md#slides-discussion).

### D30 · Recorded October 18: keep longer-term requests as a roadmap

**Direction.** Explore partial-use tracking with explicit quantity, display and expiry behaviour; a history/calendar of used, saved and tossed food; recipe history with photos; and bookmarked recipes. Present shared fridge as a next step and HelloFresh/meal-kit integration as a possible future partnership.

**Reason.** Participants need inventory updates to match how they actually consume food, and Jackie's participant wanted a way to revisit past use and recipes. These requests extend beyond the immediate whole-item interaction and presentation scope.

**Status.** Roadmap ideas, with no delivery commitment or confirmed partnership. Keep these separate from D28's proposed fixes and D29's assessed demo.

**Evidence:** [feature roadmap](meeting-notes/usability-diary-and-midpoint-pitch.md#feature-roadmap-long-term).

### D31 · Recorded October 18: prepare the pitch and finish the accessibility report

**Decision and logistics.** The supplied summary schedules the midpoint pitch for **Thursday, October 22, 5:00–8:00 PM, UTSU Student Commons, Room SU 444**, with ten minutes to pitch and ten minutes of discussion per team. It mentions a potential Autodesk senior designer through Maciej's contact; attendance is not confirmed. Practice is planned for Wednesday. Team members should review/comment on the Figma slides individually, then meet **Monday, October 19 at 7:30 PM** to edit them (listed with Jacklyn).

Use a simple, deadpan “Gary the yogurt” or cheese skit: food enters the fridge and emerges mouldy. James volunteered to play the fridge with a cape/drape. The cheese costume proposal uses three yellow Bristol boards taped into a triangle, drawn circles and germ cutouts; materials still need procuring. The Too Good To Go skit was dropped as too niche and less relatable.

**Accessibility follow-up.** Jackie has drafted the accessibility report. The team is to review and finalize it by **Monday, October 19**, focusing on the remediation-plan wording and the SME interviews section.

**Status.** Reported plans, assignments and deadlines. This entry records no completed slide review, report finalization, rehearsal or material purchase. Full next steps and the supplied Granola transcript link remain in the meeting record.

**Evidence:** [presentation logistics](meeting-notes/usability-diary-and-midpoint-pitch.md#presentation-logistics); [next steps](meeting-notes/usability-diary-and-midpoint-pitch.md#next-steps); [skit discussion](meeting-notes/usability-diary-and-midpoint-pitch.md#slides-discussion).

### D32 · Recorded October 21: lead with remembering food and feeling in control

**Decision.** Use the headline **“FridgePal helps busy people remember what’s in the fridge, use it in time, and waste less”**, replacing “helps busy people eat the food they buy.” Adopt **“A little less waste, a lot more control”** as the tagline, superseding D29’s “Eat what you bring home.” Position the product around feeling in control and using what people buy, rather than leading with money.

**Reason and alternatives.** Remove shared-fridge framing from the one-liner because cohabitation represents one persona; the broader problem is losing track of food. Keep the audience broad enough to include busy people across household arrangements.

**Status.** Recorded copy and positioning decisions; revised slides and product copy have not been checked.

**Evidence:** [product one-liner and tagline](meeting-notes/pitch-positioning-control-map-and-demo.md#product-one-liner-and-tagline).

### D33 · Recorded October 21: make forgotten food the problem-slide focus

**Decision.** Use **“Some food is forgotten the moment they close the fridge”** as the problem headline, following “Food isn’t wasted at the store, it’s forgotten at home.” Show the diary-study figures **4 of 6 tossed items had been forgotten**, **0 of 5 participants kept a fridge list**, and **3 of 5 had a meal plan fall through**. Call out dairy and produce as commonly tossed items.

**Evidence limits.** Retain the cheese example, “It gets pushed to the back of the fridge where you don’t often see it.” The notes describe this as grounded in research, but not necessarily verbatim; verify the wording before presenting it as a direct participant quotation. The new 4-of-6 figure differs from D27’s 5-of-7 figure, and “kept a fridge list” differs from the earlier “consistently tracked fridge contents.” Preserve both records until the underlying diary data and counting criteria are reconciled.

**Status.** Recorded slide content based on reported research. The later figures do not independently correct or invalidate the earlier summary.

**Evidence:** [problem framing and evidence slide](meeting-notes/pitch-positioning-control-map-and-demo.md#problem-framing-and-evidence-slide); [earlier diary summary](meeting-notes/usability-diary-and-midpoint-pitch.md#diary-study-findings).

### D34 · Recorded October 21: keep O3 and make timely noticing the core value

**Decision.** Express the North Star as **“More food gets consumed before expiring”** and the opportunity as **“Notice seldom-used food before it spoils.”** Target the journey step “Notice food before it spoils,” between “Shop and store” and “Decide and use.” Keep the opportunity tree unchanged from Week 3 and simplify its slide visually after Junaid added the full tree.

**Reason.** Noticing and assessing food remain the main focus; recipes and other features are secondary. The core selling point is a notification flagging food going bad, which depends on making logging effortless enough to maintain accurate inventory.

**Status.** Reaffirmed product focus and presentation wording. This outcome statement does not resolve D03’s operational metric, denominator or expiry-condition questions, or establish notification effectiveness.

**Evidence:** [North Star and opportunity tree](meeting-notes/pitch-positioning-control-map-and-demo.md#north-star-and-opportunity-tree).

### D35 · Recorded October 21: compare alternatives in one reading order

**Decision.** Arrange memory, tracker apps and surplus solutions as three cards in a single row, followed by FridgePal as the fourth card. Use one row rather than a grid to make the reading order clear.

**Reason.** Frame memory as low effort but unreliable and cognitively demanding; tracker apps as tedious and homework-like; and surplus solutions such as Too Good To Go and Flash Food as addressing eco-intent without preventing food from going bad at home.

**Status.** Recorded competitive-slide framing, not independently verified competitor research or a demonstrated advantage over those alternatives.

**Evidence:** [competitive landscape slide](meeting-notes/pitch-positioning-control-map-and-demo.md#competitive-landscape-slide).

### D36 · Recorded October 21: show AI proposals and human decisions in one grocery flow

**Decision.** Build the control map as the class’s system/decision map, scoped to one grocery-run task. Show where AI proposes and the human approves: AI estimates freshness and flags expiring food; the human decides whether to use or toss. Identify ingredient scanning, freshness estimation and recipe suggestions as the three AI touchpoints, with notifications described as AI-assisted through suggestions based on food going bad.

**Reason.** The supplied notes say the brief requires this control map. This later requirement qualifies D29’s earlier instruction to remove the AI-in-product angle from the slides.

**Status.** Junaid is assigned the diagram. The brief, diagram, implementation of these boundaries and human approval behaviour have not been independently checked for this addition.

**Evidence:** [control map discussion](meeting-notes/pitch-positioning-control-map-and-demo.md#control-map-system-map).

### D37 · Recorded October 21: reduce logging friction and reject an in-fridge camera

**Decision.** Prefer receipt scanning on a grocery run as the primary input and one-click recipe-based consumption logging. Keep voice entry, such as reporting a clove of garlic used, as a future idea. Reject the in-fridge camera alternative in this discussion.

**Reason and alternatives.** Busy users may not log consistently: item-by-item input is too much effort, and even recipe-based batch logging requires discipline. The camera discussion raised privacy, cost (reported as roughly $99+), installation and visibility problems, including occluded food and darkness with the door closed. The notes also contain an unverified comparison with LG smart-fridge cameras; it is not treated here as established product behaviour.

**Status.** Recorded preferred approaches and risk assessment, not proof of effortless or accurate logging. The team describes minimum value as a window into fridge contents and maximum potential value as smart shopping reminders supported by accurate inventory. Lala is assigned to ask diary participants about camera comfort; no responses or completed follow-up are recorded.

**Evidence:** [logging friction and risk discussion](meeting-notes/pitch-positioning-control-map-and-demo.md#logging-friction-and-risk-discussion).

### D38 · Recorded October 21: rehearse a short skit and a live end-to-end demo

**Decision.** Open with a short skit, then problem framing and solution. A proposed transition refers back to the “poor block of cheese.” Run the demo live, with slides and the app side by side, following **scan receipt → auto-generate item list → view fridge → suggest recipe → consume items**. Budget about 2.5 minutes for the demo, about three minutes for skit plus demo and about seven minutes for slides. David and Junaid are likely demo presenters, pending assignment.

**Slide scope.** The notes report approximately 16 slides after hiding duplicates and placeholders. Keep the need section under one minute and at most four slides; combine measurement into one slide about what will be measured. The notes say no quantitative user research data is available yet, despite the diary counts in D33; clarify the intended distinction before making a broader claim. Frame the ask/risk around “How do we incentivize users to log?” and slide 16 around “How do we make checking the AI feel like a glance, without missing its mistakes?”

**Assignments and logistics.** Junaid is assigned to run finalized content through Claude and reformat the deck. The notes schedule the next meeting for **Tuesday, October 20 at 7 PM**, potentially shifting to 8 PM, to finalize the skit, rehearse the demo, assign slides and address the measurement slide. This is a historical plan as of this October 21 addition; completion is not recorded. The notes name “Janae (Junaid)” once and Junaid in the final action list; no separate person or assignment is inferred.

**Status.** Recorded presentation plan and follow-ups. No rehearsal, final presenter assignment, slide completion or successful live demo is established by these notes.

**Evidence:** [skit and demo structure](meeting-notes/pitch-positioning-control-map-and-demo.md#skit-and-demo-structure); [presentation timing and next steps](meeting-notes/pitch-positioning-control-map-and-demo.md#presentation-timing-and-next-steps); [next meeting](meeting-notes/pitch-positioning-control-map-and-demo.md#next-meeting).

### D39 · Recorded November 3: reduce the need to open the app

**Direction.** Minimize friction for busy users and explore notifications, widgets and Dynamic Island as primary touchpoints outside the app, including at home and at the grocery store. Recipe and purchase suggestions based on fridge contents are proposed for the grocery-store context.

**Status.** A direction for feature work and testing, not evidence that these touchpoints are effective or fully implemented. The notes report working Dynamic Island and system events, but this update does not verify them.

**Evidence:** [demo feedback and priorities](meeting-notes/demo-feedback-review.md).

### D40 · Recorded November 3: narrow the audience and explore skins

**Direction.** The discussion leaned toward busy people or college students, with cost savings as the clearest niche. Students' time, budget, meal planning and low-effort cooking needs were raised; eco-conscious users and community-impact features remain alternatives. The target group is not yet settled.

**Proposal and ownership.** Offer two or three selectable skins, previewed during onboarding and applied across the app. Jacklyn will take on onboarding and skin customization; the notes cite existing XP settings as a base. These proposals and the reported base have not been independently verified.

**Evidence:** [demo feedback and development ownership](meeting-notes/demo-feedback-review.md).

### D41 · Recorded November 3: explore lower-friction inventory updates

**Proposals.** Explore fridge scanning with multiple photo angles and voice input, alongside recipe personalization and cost linking. The team raised the risk of hidden items causing false deletions: absence from a photo should not by itself be treated as evidence that an item was used. Voice providers were mentioned as options, not selected.

**Status.** These are feature candidates, not validated accuracy claims or a completed implementation. The photo proposal is distinct from the in-fridge camera rejected in D37; the notes do not settle the capture workflow.

**Evidence:** [feature priorities](meeting-notes/demo-feedback-review.md#feature-prioritization).

### D42 · Recorded November 3: assign feature work and follow-up testing

**Plan.** Each member picks and builds a prioritized feature; the notes say small changes go to main and larger changes use branches. Lala will investigate Apple Developer setup and own notifications; Junaid will add teammates to Supabase and PostHog after receiving their email addresses. The team plans a channel or thread for notifying others when features are pushed and more usability testing the following week after features are built.

**Status.** Assignments and plans are recorded, not verified as complete. The account limits and requirements reported in the meeting, as well as the November 19 essay deadline, have not been independently checked. The meeting date is unknown, so the testing week cannot be dated from these notes.

**Evidence:** [development ownership and next steps](meeting-notes/demo-feedback-review.md).

## Open decisions and validation gaps

These are follow-ups exposed by the October 15 audit, rather than new agreements made by this logbook. D27–D42 add later reported evidence, directions and plans; they do not close these gaps or verify later code.

| Question | Evidence and next decision needed |
| --- | --- |
| Which diary figures and quote wording should the pitch use? | D33 reports 4 of 6 forgotten tossed items versus D27’s 5 of 7, and the tracking descriptions differ. Reconcile the diary records and counting criteria; check the cheese quotation against its source. Clarify what “no quantitative user research data yet” means alongside the reported diary counts. |
| Does visibility change what people use? | T1 is specified, but its completed participant outcomes are not linked in the audited sources. Run or attach the consistent sorted/unsorted study before claiming it passed. |
| Will people keep the inventory current and act on alerts? | Logging willingness, useful app-opening moments and notification effectiveness remain assumptions. Recipe, email and reward implementations do not resolve them by themselves. |
| What exactly counts as a rescued item? | `weeklySavedCount` counts all “used” outcomes in the last seven days, without testing use before expiry. `LoggedOutcome` also omits the item's expiry date. Reconcile this with the original North Star and define the unit (entry, batch or physical item), expiry condition and denominator. |
| Which urgency rule should each surface use? | Meeting proposal: final 20% of shelf life. Main freshness: ≤2 days. Native digest: ≤1 day. Recipes: ≤3 days. Decide whether the differences are intentional and test whether the warning gives enough time to act. |
| How should unknown quantities and dates appear? | The V0/receipt contracts preserve unknowns, while Gemini's current prompt/output can default quantity to `1` and supply shelf-life estimates. Decide what is a suggestion, what needs confirmation and how uncertainty is shown. |
| How should expiry trust be established? | The original scope left the date/status model open. Current code requires an estimate date and allows edits. No audited study establishes trust in category or model-generated estimates; the app's own item screen labels dates as estimates rather than food-safety advice. |
| How far does household scope extend? | Main has membership, claims and event/store infrastructure; a complete tested sharing/coordination experience is not established here. Decide ownership, simultaneous edits and whether this belongs in the initial audience. |
| Are frozen items part of the core inventory? | Photo prompts support clearly frozen food, but the meeting deferred freezer tracking. Decide whether this remains an estimate exception or needs a separate storage model and interface. |
| Which features belong in the assessed demo? | The current scope includes recipes; shopping is still on a separate branch, and household infrastructure exceeds the earlier exclusion. Update acceptance criteria to match whichever scope the team adopts. |
| Is chat an alternative product direction or a separate demonstration? | PR #6 implements a shared guest kitchen with a narrower list/add/use scope. Compare it with the mobile flow and decide what the team wants to learn before treating it as the selected baseline. |
| What quality does the current scanner achieve? | Earlier native fixtures, historical CI and live Jev replays do not measure Gemini's present accuracy, correction burden or latency. Evaluate the current route on a consented, held-out set and compare effort with manual entry. |
| Which re-engagement channels work in the delivered build? | Email flows are documented, native digest scheduling exists, and browser nudges are disabled on `main-web`. Verify actual delivery and user response on the intended platform before making effectiveness claims. |
| What do savings and retention represent? | The app uses a flat $4-per-item estimate. Test profiles are tagged/excluded, and self-reported use remains a proxy. Report those limits alongside the metric. |

Code evidence for the measurement questions: [weekly count/outcome handling][store-code], [outcome fields/freshness][freshness-code], [scan output][haul-code] and [analytics definitions](product/analytics-and-growth.md).

## Branch and PR coverage

The audit fetched all **13 remote branches**, **80 distinct commits reachable from those branches** and **six pull-request head refs**. Main contained 49 commits before this documentation addition. A branch name is a historical pointer, not evidence that all its functionality remains active. The entries above include work that never merged so the record preserves alternative directions. The final refresh included the chat branch and PR #6 published during preparation. The receipt OCR branch was later retired; its audited head is preserved at the [`archive/receipt-ocr` tag](https://github.com/junaidahmrana/inf2573-group-one/tree/archive/receipt-ocr).

| Remote branch | Audited head | Relationship to audited main and decision coverage |
| --- | --- | --- |
| `main` | `6647451` | Integrated baseline; D01–D06 and D12–D23, with historical transitions noted. |
| `prototype-v0` | `cea3004` | Divergent Expo visibility experiment; D07–D08; PR #1 open. |
| `fridgepal-figma-prototype` | `5a047ba` | Separate Figma Make interface; D09; PR #2 open. |
| `feature/receipt-OCR` | `92e8512` | Divergent API/native OCR, parsing, catalogue and evaluation history; D10–D13. Some code was copied into the app without merging the whole branch. |
| `ios-v0` | `7585a21` | Ancestor of main; FridgeKeeper/Supabase/Claude baseline; D14–D15. |
| `fridgepal-paddle-ocr` | `ad64573` | Ancestor of main; native-only FridgePal and onboarding changes; D14. |
| `fridgepal-gemini` | `3eb06a4` | Ancestor of main; recipe/photo/email/analytics and restocking work; D17–D19. Despite its name, this head predates the final Gemini-only scanner. |
| `codex/fridgepal-receipt-review` | `ad6c104` | Ancestor of main through merged PR #3; D16 and D21; later scanner removal supersedes it. |
| `codex/receipt-row-association` | `af8fa2d` | One unique fix commit, PR #4 open. Uses local text baselines/product-code anchors for curved receipts and filters departments/discounts while preserving purchases and unknown counts. Applies to the historical native stack; not integrated into current Gemini main. |
| `codex/remove-receipt-tests-from-ci` | `863f256` | Ancestor of main through merged PR #5; D21. |
| `main-web` | `0f44c71` | Five commits beyond main, including a merge; remote browser-testing adaptation; D24. |
| `shopping-list` | `e81cd6d` | Three commits beyond main; shopping/store-handoff experiment; D25. |
| `codex/whatsapp-prototype` | `84d7438` | Shared guest browser chat; D26; PR #6 open. Two unique commits; its base predates the last two main gesture commits. |

**PRs reviewed:** [#1][pr1] and [#2][pr2] open; [#3][pr3] merged; [#4][pr4] open; [#5][pr5] merged; [#6][pr6] open. PR #4 supplies the detailed failure/replay evidence for the unmerged native row-association fix. These states describe the snapshot, not a standing promise about future branch state.

**Local branches checked in the existing project checkout:** `David/v0` (`3f451ee`, the opportunity-tree commit), `codex/fridgepal-receipt-review` (`ad6c104`), `codex/receipt-review-local-backup` (`25cc1e3`, local receipt-rewiring backup), `codex/receipt-row-association` (`af8fa2d`), `codex/retire-jev` (`c166a0d`), `codex/whatsapp-prototype` (`84d7438` at the final refresh), `feature/receipt-OCR` (`92e8512`) and local `main` (`f3fbf26`). Uncommitted local work and backup contents are not treated as adopted team decisions, and their branch names do not establish a shipped feature.

## Source and authorship note

This is an AI-assisted retrospective prepared with Codex from the supplied meeting summary and the repository evidence linked throughout. It does not invent attendance, votes, personal contributions, participant responses or delivery results. The source authors and code contributors remain those recorded in the original artifacts and Git history. No participant testing, app build, deployment or fresh OCR benchmark was performed to prepare this document.

The October 18 addition was also prepared with Codex from the user-supplied summary, preserved in the linked meeting record. The underlying transcript, session recordings and diary logs were not independently reviewed for this addition.

The October 21 addition was prepared with Codex from the user-supplied summary, preserved in its linked meeting record. The transcript, diary records, deck, brief and later implementation were not independently reviewed for this addition.

For future entries, record the date, decision, alternatives considered, reason, status and a specific artifact or commit. When a decision changes, retain the earlier entry and link the replacement so the team can explain the progression.

[main-snapshot]: https://github.com/junaidahmrana/inf2573-group-one/commit/6647451
[concept-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/a1e6cdd
[tree-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/3f451ee
[archive-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/2b1c1e2
[meeting-commit]: https://github.com/junaidahmrana/inf2573-group-one/blob/fd57f3d/docs/meeting-notes/app-vision-and-sketch-zero.md
[persona-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/0f53892
[scope-commit]: https://github.com/junaidahmrana/inf2573-group-one/blob/fb957a8/docs/product/v0-scope.md
[prototype-spec]: https://github.com/junaidahmrana/inf2573-group-one/blob/cea3004/spec-v0.md
[prototype-readme]: https://github.com/junaidahmrana/inf2573-group-one/blob/cea3004/app/README.md
[stacks-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/17ae6b9
[phone-layout-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/036e6d6
[figma-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/5a047ba
[figma-source]: https://github.com/junaidahmrana/inf2573-group-one/blob/5a047ba/fridgepal-prototype/src/App.tsx
[ocr-plan-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/4ef5e44
[device-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/c9f57e1
[receipt-prd]: https://github.com/junaidahmrana/inf2573-group-one/blob/92e8512/docs/prd/receipt-ocr.md
[receipt-backlog]: https://github.com/junaidahmrana/inf2573-group-one/blob/92e8512/backlog.md
[native-demo-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/a9714ad
[normalization-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/0e6b1a4
[receipt-demo-readme]: https://github.com/junaidahmrana/inf2573-group-one/blob/92e8512/apps/receipt-demo/README.md
[parser-evaluation]: https://github.com/junaidahmrana/inf2573-group-one/blob/92e8512/docs/decisions/receipt-parser-evaluation.md
[line-filtering]: https://github.com/junaidahmrana/inf2573-group-one/blob/92e8512/docs/decisions/receipt-line-filtering.md
[catalogue-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/afb7057
[ios-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/7585a21
[paddle-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/3e3e11c
[ondevice-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/857e8f7
[onboarding-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/ad64573
[flame-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/6c7c0ca
[streak-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/50b8759
[jev-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/1873cd3
[jev-readme]: https://github.com/junaidahmrana/inf2573-group-one/blob/ad6c104/supabase/functions/receipt-review/README.md
[ai-recipes-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/755a90c
[model-fallback-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/1982eed
[recipe-ranking-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/404de6e
[grocery-scan-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/3f07131
[photo-estimates-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/18609bd
[corrections-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/1c0522f
[email-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/b29e86b
[growth-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/c7739d0
[restock-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/3eb06a4
[test-profile-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/22b855a
[receipt-ci-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/e1e37f2
[gemini-only-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/532a76e
[copy-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/9984bc4
[short-copy-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/f3fbf26
[gestures-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/ab4611e
[hold-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/6647451
[web-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/b3b44a8
[web-onboarding-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/9c670bb
[web-hosting-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/d1c924b
[web-merge-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/0f44c71
[shopping-first-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/b335da3
[shopping-search-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/16c4100
[shopping-final-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/e81cd6d
[chat-commit]: https://github.com/junaidahmrana/inf2573-group-one/commit/1640f92
[chat-browser-readme]: https://github.com/junaidahmrana/inf2573-group-one/blob/84d7438/apps/chat-demo/README.md
[chat-backend-readme]: https://github.com/junaidahmrana/inf2573-group-one/blob/84d7438/supabase/functions/fridge-chat/README.md
[freshness-code]: https://github.com/junaidahmrana/inf2573-group-one/blob/6647451/mobile/src/types/fridge.ts
[nudges-code]: https://github.com/junaidahmrana/inf2573-group-one/blob/6647451/mobile/src/lib/nudges.ts
[recipes-code]: https://github.com/junaidahmrana/inf2573-group-one/blob/6647451/supabase/functions/recipes/index.ts
[store-code]: https://github.com/junaidahmrana/inf2573-group-one/blob/6647451/mobile/src/store/fridgeStore.ts
[gamification-code]: https://github.com/junaidahmrana/inf2573-group-one/blob/6647451/mobile/src/lib/gamification.ts
[test-profile-code]: https://github.com/junaidahmrana/inf2573-group-one/blob/6647451/mobile/src/lib/testProfile.ts
[scan-code]: https://github.com/junaidahmrana/inf2573-group-one/blob/6647451/mobile/src/lib/scan.ts
[haul-code]: https://github.com/junaidahmrana/inf2573-group-one/blob/6647451/supabase/functions/haul/index.ts
[checks-code]: https://github.com/junaidahmrana/inf2573-group-one/blob/6647451/.github/workflows/app-checks.yml
[pr1]: https://github.com/junaidahmrana/inf2573-group-one/pull/1
[pr2]: https://github.com/junaidahmrana/inf2573-group-one/pull/2
[pr3]: https://github.com/junaidahmrana/inf2573-group-one/pull/3
[pr4]: https://github.com/junaidahmrana/inf2573-group-one/pull/4
[pr5]: https://github.com/junaidahmrana/inf2573-group-one/pull/5
[pr6]: https://github.com/junaidahmrana/inf2573-group-one/pull/6
