# GRID recommendation evals: final pass

Fixed clock 2026-11-20T20:00:00.000Z (Friday 3pm Toronto). V3 and V4 are frozen copies in `evals/baselines/`; V5 is `src/lib/recommend.ts`. Every dimension stands alone; there is no overall score. All of this is automated: none of it measures whether people find GRID useful (that needs the human review, not run).

## 1. Grounding

| | V3 | V4 | V5 |
|---|---|---|---|
| Scenarios where every shown item’s evidence resolves | 26/26 | 26/26 | 26/26 |
| Items shown | 23 | 24 | 24 |

## 2. Restraint

| | V3 | V4 | V5 |
|---|---|---|---|
| Agrees with the frozen team labels | 24/26 | 25/26 | 25/26 |
| Agrees with the current oracle (s19 corrected, G15) | 25/26 | 26/26 | 26/26 |
| Quiet where quiet is expected (oracle) | 9/9 | 9/9 | 9/9 |
| Never more than 3 | yes | yes | yes |

## 3. Personalisation sensitivity

| | V3 | V4 | V5 |
|---|---|---|---|
| Unrelated-profile swap changes what is shown (scenarios showing anything) | 3/16 | 2/17 | 2/17 |

Read with section 4: from V4, time decides urgency and goal fit orders items of the same urgency, so a lower number here can be the intended result (s24).

## 4. Temporal priority

| Situation | V3 | V4 | V5 |
|---|---|---|---|
| Chat tomorrow vs non-urgent promise | commitment → prep | prep → commitment | prep → commitment |
| Chat tomorrow vs promise due today | prep → commitment | commitment → prep | commitment → prep |
| Chat in 3 days vs overdue promise | prep → commitment | commitment → prep | commitment → prep |
| Off-goal chat tomorrow vs on-goal promise and practice | commitment → practice → prep | prep → commitment → practice | prep → commitment → practice |

## 5. Commitment visibility

| Situation | V3 | V4 | V5 |
|---|---|---|---|
| Off-goal promise due tomorrow vs on-goal undated | due one hidden | due one shown | due one shown |
| Four open promises | 1 shown, 0 listed | 1 shown, 3 listed | 1 shown, 3 listed |

Dataset-wide: open promises hidden with no trace on screen: V3 5, V4 0, V5 0.

## 6. Post-event capture

| Situation | V3 | V4 | V5 |
|---|---|---|---|
| Event yesterday, a person added, nothing written | quiet | asks | asks |
| Event 3.1 days ago | quiet | quiet | quiet |
| Event yesterday with a written note | quiet | quiet | quiet |

## 7. Reconnect timing (rhythm the user set: 30 days)

| Situation | V3 | V4 | V5 |
|---|---|---|---|
| Day 29 | — | — | — |
| Day 30 (rhythm reached) | — | — | reminder |
| Day 31 | reminder | reminder | reminder |
| Day 45, chat with them already planned | — | — | — |

Interrupt for a reconnect 30 days overdue, notifications on: no (current engagement policy; reconnect is never an interruption).

## 8. Practice-intention persistence

| Situation | V3 | V4 | V5 |
|---|---|---|---|
| Skill intention, 2 days old, no chat coming up | shown | shown | held (waiting-for-moment) |
| Skill intention, 6.5 days old, no chat coming up | held (below-threshold) | held (below-threshold) | held (waiting-for-moment) |
| Skill intention, 40 days old, chat with Jordan in 2 days | shown | shown | shown |
| Specific intention, chat with the same person in 3 days | shown | shown | shown |
| Specific intention, unrelated chat in 2 days | shown | shown | held (waiting-for-moment) |

V3/V4 had no notion of "waiting": the intention either cleared the score line or fell below it, depending on age and how often it had been shown. V5 shows it only at a moment it fits and otherwise keeps it (trace gate "waiting-for-moment"; listed on the chat prep page).

## 9. Impression accuracy (what "shown" means)

| | V3 | V4 | V5 |
|---|---|---|---|
| Definition | every Home render | ≥50% on screen for 1 s, tab visible, once per tab session | same as V4 |
| Below-fold item on load | counted | not counted (browser-checked 22 Nov) | not counted (code unchanged) |
| Reload in the same session | counted again | not counted again (browser-checked) | same |
| Unit tests | none | 11 (`tests/exposure.test.ts`) | 11 |

Thresholds are judgement calls, not validated (G18). Exposure is logged only in the browser; nothing reaches Supabase yet.

