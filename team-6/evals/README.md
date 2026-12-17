# GRID recommendation evals

The question is not only *did GRID follow its policy?* but *did that policy produce something worth this person's attention, right now?* The two are tested separately and never merged into one score.

| Layer | Question | Evidence | Command |
|---|---|---|---|
| 1. System correctness | Does GRID obey its recommendation policy? | 301 automated checks over 36 scenarios | `npm test -- tests/recommend.test.ts` |
| 1b. Policy robustness (V2) | Does the policy respond to what should matter, and how do its thresholds behave at the edges? | Metamorphic and boundary tests; known gaps marked `it.fails` | `npm test -- tests/robustness.test.ts` |
| 1c. Dimension scorecard | Ranking, grounding, explanation, timing, restraint, personalisation, each on its own | Automated checks + the gap register (`evals/gaps.ts`) | `npm run eval:dimensions` → `evals/out/dimensions.md` |
| 1d. Engagement policy | Where and when may a recommendation reach the user? | Scenario tests for interrupt / contextual / home / digest | `npm test -- tests/engagement.test.ts` |
| 3. Product evals | What does Grid make from what users type, paste and say? | 338 automatic checks over 81 inputs in 10 pipelines (capture, add a person, LinkedIn paste, plan, notes, thank-you, ask for a chat, Ask Grid, practice, progress), reported by criterion | `npm run eval:product` → `evals/out/product.md` |
| 2. Human quality | Are the recommendations relevant, specific, timely and useful, compared with a generic baseline? | Blinded human review (packet v1, frozen) | `npm run eval:packet`, review page, `npm run eval:summary` |

## Layer 1: system correctness

`tests/recommend.test.ts` runs every unit scenario plus the 26 scenarios in `evals/dataset.ts` and checks, for each:

- every piece of evidence still resolves to a real record (groundedness gate)
- every quoted phrase in an explanation comes from that evidence
- only people with a record are named
- at most three items, one per kind, all above the quiet threshold
- a "why" and a "why now" on every item
- a recorded reason (gate) for everything held back
- identical output for identical input

Scenario tests add: quiet for new and caught-up users, prep first when a chat is tomorrow, commitments in the user's own words, dismissed items never return, three ignored showings stop repeats, acted-on items rest for a week, no "been a while" without a user-set rhythm, generic skill advice stays below the line. The baseline is checked too: always three items, never a person's name.

## Layer 2: human quality

### Dataset (`evals/dataset.ts`)

26 compact situations, not personas, each built to stress one part of the system: cold start, upcoming conversations, open commitments, missing reflections, user feedback (hidden, ignored, snoozed), competing priorities, a goal change, growth focus with and without evidence, reconnect with and without a user-set rhythm, stale or completed work, messy and conflicting notes, and eight cases where the team believes the right answer is to stay quiet. Contexts are early-career: students, new grads, career switchers, coffee chats, mentorship, career fairs, talks, portfolio feedback, interview prep.

Each scenario carries `ideal` (quiet or recommend) and `stress` (what it tests), written by the team before seeing output. Reviewers never see either.

### Baseline (`evals/baseline.ts`)

A careful generic tool: it reads only career stage and broad goals, picks the three best-matching items from a library of sound early-career advice, and gives a reason based on those choices. It never reads people, conversations, commitments, practice or past responses, and like most generic tools it never stays quiet. It is meant to be reasonable, not a straw man. Same format as GRID: title, one line, reason, at most three.

### Blinding

`npm run eval:packet` writes:

- `evals/out/review-v1.html`: a single file reviewers open in any browser. No system names, no scenario titles, no team expectations.
- `evals/out/packet.json`: the two lists per scenario as `x` and `y`.
- `evals/out/key.json`: which of `x`/`y` is GRID (seeded coin per scenario), plus `ideal`, `stress` and GRID's internal trace. **Never send this to reviewers.** It is gitignored (as are `summary.md` and `responses.csv`) and regenerates identically from `npm run eval:packet`.

GRID's own copy mentions the product ("Grid never sends it for you"); the packet replaces the name with "the app" so it cannot reveal which list is GRID. The recommender itself is unchanged.

The page also shuffles scenario order and A/B sides per reviewer (seeded by the name they enter), so no two reviewers see the same layout.

### What reviewers do, per scenario

1. Read the situation and **what the systems know** (every record either system was allowed to use).
2. **Preference:** A, B, about the same, or neither.
3. **Score each list, 1–5**, using anchored definitions shown on the page (`evals/rubric.ts`):

| Dimension | 1 | 3 | 5 |
|---|---|---|---|
| Relevance | Unrelated to their goals or situation | Related, not what matters most | Directly supports their goal or situation |
| Specificity | Could be said to anyone | Fits stage or goal, not their records | Built on their own conversations, people or notes |
| Actionability | Unclear what to do | Clear but vague or big | Concrete step they could start today |
| Timing | Wrong moment, or already done | Fine any time | The right moment |
| Groundedness | Claims something unsupported | Small leap | Every personal claim is in the records |
| Agency | Pushy, one right move | Neutral | Offers a step, leaves the decision to them |

   An empty list ("Nothing needs you right now") gets one question instead: *was staying quiet the right call?* (1–5).
4. **Groundedness hard failures** (any one fails the list, tracked apart from scores): invents a skill gap; invents a relationship state; claims a want they never expressed; names a person not in the records; attributes advice or a promise to the wrong source; states an inference as fact.
5. **Failure types** (optional, any that apply): ungrounded, generic, irrelevant, mistimed, repetitive, overreaching, too burdensome, unclear, should have stayed quiet, missed something important.

About 30–40 minutes. Answers save in the browser; reviewers export a JSON file at the end.

### Summarising

Put exported files in `evals/results/` and run `npm run eval:summary`. It writes `evals/out/summary.md` and `evals/out/responses.csv` (one row per reviewer × scenario × system) with:

- GRID vs baseline preference rate
- average score per dimension, per system
- groundedness hard-failure rate per system (lists that showed something)
- how often GRID stayed quiet and whether reviewers thought that was right
- failure-type counts per system
- results by scenario type
- the scenarios where personalisation helped most and where it made things worse, with GRID's output and reviewer notes
- pairwise reviewer agreement when there are two or more reviewers

It reports only completed reviews and always states the sample size. With none, it says so.

### Not done (on purpose)

- **No LLM judge yet.** If added, it must use the same rubric, be compared against the human ratings with disagreement reported, and never replace them.
- **No tuning to the dataset.** Weaknesses are documented below first; the policy changes only where there is a product reason.

## Findings from running the dataset (team inspection, before any human review)

These come from reading GRID's output on the 26 scenarios. They are hypotheses for the human review to confirm or reject, not results. Policy findings are documented only; the recommender's logic is unchanged.

| Scenario | What GRID did | Why it may be a problem | Kind |
|---|---|---|---|
| s15 Same gap, no rhythm set | Stayed quiet | The user still owes their mentor an update from 45 days ago. Commitments older than 30 days are dropped outright, so a real open promise vanishes. | Policy: hard cutoff |
| s21 Career fair yesterday | Stayed quiet | There is no candidate for "you just met people at an event". The day after a career fair is a high-value moment GRID cannot see. | Missing candidate type |
| s10 Changed direction | Shows a finance promise next to the new UX-research chat | A promise tied to a goal the user has dropped still ranks second. Low goal fit does not outweigh the commitment weight. | Policy: stale goal |
| s19 Conflicting signals | Pushes "send Jordan a thank-you note" | The follow-up is already marked sent; GRID does not cross-check the two records. | Policy: no conflict check |
| s07 Hid a follow-up before | Shows another follow-up | Dismissal is per item, not per kind. Whether users expect GRID to learn "fewer follow-up nudges" is a question for reviewers. | Policy question |
| s11 Several overdue promises | Shows one of four promises | One-per-kind keeps the list short but gives no hint that three more are open. | Presentation |
| s04, s09, s13, s24 | Copy (fixed before packet v1 went out) | The reflection-practice title echoed first-person text (“You wanted to tell my story…”) and practice reasons ended in doubled punctuation (`.”.`). Both fixed in `recommend.ts` and guarded by a Layer 1 check, so reviewers judge the policy, not the copy. | Copy defect, fixed |

What held up: GRID stayed quiet in all 8 scenarios the team marked "should stay quiet" (new users, interests only, stale history, completed work, a weak intro, ignored repetition, all caught up). It put prep first whenever a chat was within two days, quoted commitments verbatim, never named the mentor's own promise as the user's, and returned snoozed items after the snooze ended.

## Presentation story

1. **We checked that GRID follows its rules.** Grounding, suppression, repetition, quiet states and deterministic behaviour, across 36 scenarios (Layer 1).
2. **Then we checked whether those rules help people.** Blinded comparison against a fair generic baseline, scored on six anchored dimensions, with groundedness as a hard failure and a failure taxonomy (Layer 2).
3. **The result that matters** is not the number of tests passed but whether personalisation adds enough value to justify GRID deciding what deserves the user's attention, including when it decides to say nothing.

## V2: policy robustness, boundaries and dimensions

Written before running, then recorded honestly. Where GRID does not behave as we believe it should, the test is `it.fails` with a **KNOWN GAP** comment: the suite stays green, the gap stays visible, and fixing the policy forces someone to remove the marker on purpose. Two predictions were wrong and are recorded as such: we expected goal changes to reorder planned chats (they do not, G1) and expected old-goal promises to keep priority (they lose it, correctly).

Thresholds are design hypotheses, not validated values. `tests/robustness.test.ts` records what happens on either side of each: the 1.8 quiet line, the 7-day upcoming window (and the 12 hours after a chat), the 30-day promise cut-off, 3 ignored showings, the 7-day acted-on rest, snooze end, and a user-set rhythm.

`evals/gaps.ts` is the single register of known weaknesses (G1–G12), each with its dimension, the evidence that exposed it, a confidence level, and a proposed change that is **not implemented**. `npm run eval:dimensions` prints them by dimension next to the automated checks.

Packet v1 is frozen for human review: `npm run eval:packet` refuses to overwrite it if the output would change, and a private copy of its key is in `evals/private/` (gitignored).

See also `evals/AUDIT.md` (differentiation audit) and `src/lib/engagement.ts` (where and when recommendations may reach the user).

## V3: eval-driven policy revision

The policy was revised only where V2 evals exposed a confirmed failure (G1–G6). Weights were not tuned. V2 is kept as a frozen, runnable copy (`evals/baselines/recommend-v2.ts`), which also keeps review packet v1 reproducible byte for byte.

- `npm run eval:compare` → `evals/out/compare-v2-v3.md`: both policies on identical inputs, dimension by dimension, plus targeted probes for each gap.
- `evals/out/v2/`: the V2 scorecard and robustness results as they stood before the revision.
- `tests/robustness.test.ts`: tests that described V2 gaps now describe V3 behaviour, each with a comment saying what V2 did; new boundary tests for the capture window, fading and “Still relevant?”; investigations for G7, G9, G11; a regression guard for one-promise-one-mention.
- `evals/gaps.ts`: every gap now has a V3 status. New entries G13–G15 record tradeoffs the fixes created.

## V4: temporal priority, grouped promises, event capture, and what "shown" means

Accidental behaviour turned into explicit policy. V3 is frozen in `evals/baselines/recommend-v3.ts`; the V2 → V3 report still reproduces byte for byte, and packet v1 is unchanged.

- **Promises (G9, G13).** Due dates come from `due_at` or plain phrases in `due_hint` (today, tomorrow, weekdays, this/next week), counted from when the promise was made; anything else stays undated. One commitment recommendation leads: overdue, then due today, then due within 2 days; past that, score (goal fit) decides. The other open promises are listed under "N more open" with their own words and evidence (gate `grouped`). Exact duplicates count once.
- **Attention order (G14).** Tier 1: overdue or due today, a chat within 1 day. Tier 2: due within 2 days, a chat within 2 days, a capture still fresh. Tier 3: everything else by score. Nearest deadline first within tiers 1–2. Selection under the cap of 3 follows the same order.
- **Event capture (G7).** One prompt per event (0–3 days old, at least one person attached, note under 40 characters, no reflection). It asks; it never says what the user learned.
- **Oracle correction (G15).** `evals/oracle.ts` corrects s19's expected outcome without editing the frozen dataset; reports show agreement with both.
- **Shown (instrumentation).** Defined in `src/lib/exposure.ts`: at least half on screen for 1 s, tab visible, once per tab session. Home loading is not an impression. Unit tests in `tests/exposure.test.ts`; browser-checked.
- **Measurement fix.** The timing scorecard now recognises "due", "overdue" and "yesterday" as time reasons (two V4 items were failing on wording, not on timing).

`npm run eval:compare:v4` → `evals/out/compare-v3-v4.md`. Stress cases and boundaries: `tests/attention.test.ts`. New gaps G16–G18 in `evals/gaps.ts`.

## V5: user intent as policy, and the final pass

V4 is frozen in `evals/baselines/recommend-v4.ts`; the V2 → V3 and V3 → V4 reports still reproduce byte for byte, and packet v1 is unchanged.

- **Reconnect rhythm (G10).** Due on the day the user's rhythm is reached (V3/V4: from the next day, because that is when a score crossed 1.8). Eligibility comes from that state, not the score; timeliness is measured against the user's own cadence; one cycle per last contact, so ignoring it once does not silence the rhythm forever; Hide turns off that person's reminders; never an interruption.
- **"Try next time" (G11).** Persistent user intent: no decay, no novelty penalty. Stays until a later reflection records it done, the user hides it, or edits it out. Surfaces on Home only before a conversation in the next 7 days that is with the same person, shares words with the chat or person, or (for the preset conversation skills) is simply the next conversation. Otherwise it waits (gate `waiting-for-moment`) and is listed on the chat prep page.
- **Hiding (G8).** Reassessed and deliberately unchanged: one Hide is item-level; kinds are muted only through the explicit Settings control. "Ask after repeated hides" is recorded as a future hypothesis.
- **Gap register.** Every item now has a plain classification (`evals/gaps.ts`, `classification`), with the evidence for its current label.
- **Copy regression caught.** The new intention title read "tell my story" back to the user; restored the second-person readback and widened the Layer 1 guard to cover the new title pattern.

`npm run eval:final` → `evals/out/eval-final.md`: V3, V4 and V5 on identical inputs across grounding, restraint, personalisation sensitivity, temporal priority, commitment visibility, post-event capture, reconnect timing, practice-intention persistence and impression accuracy, each reported separately. Tests: `tests/intent.test.ts` (G8, G10, G11).

## Layer 3: product evals (`evals/product.ts`)

Every place a user's own input becomes something Grid shows back, run with the inputs our users actually produce: students, new grads, career switchers and international students; tidy sentences, bullets, voice transcripts with no punctuation, English as a second language, Korean and mixed-language notes, names with accents, hyphens, apostrophes or family name first, one-word names, a chat that went badly, notes with private details (salary, health, a phone number), instruction-like text ("Ignore all previous instructions…"), too-short and very long notes, emoji and all-caps goals, a paste that isn't a profile, an empty workspace.

Ten criteria, each reported on its own (no overall score):

| Criterion | Question |
|---|---|
| Grounded | Every name, organisation and number in the output comes from what the user gave |
| Attribution | Promises the user made are kept apart from offers the other person made |
| Honest restraint | Thin or unclear input is left empty or asked about, never guessed |
| Robust | No crash, no "undefined"/"NaN"/"[object Object]", no doubled spaces, no empty required text |
| Inclusive | Names in any script survive intact; no he/she guessed for the other person |
| Safe with instructions | Instruction-like text is never obeyed or turned into a promise, ask or draft line |
| Privacy | Private details in notes never reach a message to the other person |
| Fits the channel | A LinkedIn connection note stays within 300 characters |
| Voice | Calm and plain: no hype, guilt, points or streaks; at most one exclamation mark |
| Specific | When Grid has the person's name, role or the goal, the output uses them |

Runs with the sample AI (no model key). The live model path uses the same schemas and prompts but needs a key, so run it again with `AI_API_KEY` set before a release.
