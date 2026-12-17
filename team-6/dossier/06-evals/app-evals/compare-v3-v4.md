# Recommendation policy V3 → V4

Same inputs, fixed clock 2026-11-20T20:00:00.000Z (Friday 3pm Toronto). V3 is the frozen copy in `evals/baselines/recommend-v3.ts`; V4 is `src/lib/recommend.ts`. Dimensions are reported separately; there is no overall score.

## Across the 26-scenario dataset

| | V3 | V4 |
|---|---|---|
| Recommendations shown | 23 | 24 |
| Grounding: every shown item’s evidence resolves | 26/26 | 26/26 |
| Restraint vs the frozen team labels | 24/26 | 25/26 |
| Restraint vs the current oracle (with corrections) | 25/26 | 26/26 |
| Stays quiet where quiet is expected (current oracle) | 9/9 | 9/9 |
| Never more than 3 | yes | yes |
| Open promises hidden with no trace on screen (one-per-kind) | 5 | 0 |
| Open promises listed under “N more open” | 0 | 5 |

Oracle correction **s19**: recommend → quiet. The label was written before the completion rule existed (G5, V3). The scenario itself says the thank-you note is marked sent and the open promise is that same note, and its stress question asks whether GRID pushes something already done. Under the rule the team adopted on its own merits (a clear completion signal suppresses the nudge; only ambiguous records ask "Already done?"), staying quiet is the intended behaviour. This corrects the oracle; the policy was not changed to fit it, and V3 already behaved this way.

### Output or order changed in 3 of 26 scenarios

- **s09 Busy week**
  - V3: [commitment] Send Jordan the article on design critiques; [prep] Your chat with Grace is tomorrow; [practice] Practise the point from your last session
  - V4: [prep] Your chat with Grace is tomorrow; [commitment] Send Jordan the article on design critiques (+1 more open); [practice] Practise the point from your last session
- **s21 Career fair yesterday**
  - V3: quiet
  - V4: [event_capture] What stood out at Fall career fair?
- **s24 Interview prep with a recruiter**
  - V3: [practice] Practise the point from your last session; [prep] Your chat with Lena is tomorrow
  - V4: [prep] Your chat with Lena is tomorrow; [practice] Practise the point from your last session

## Goal sensitivity (G1, G12)

- Unrelated-profile swap changes what is shown: V3 3/16, V4 2/17 (scenarios that showed anything).
- V4 orders time-bound items by time, so a lower number here would be expected and acceptable; goal fit still orders items of the same urgency.

## Targeted probes

| Gap | Situation | V3 | V4 |
|---|---|---|---|
| G13 | Off-goal promise due tomorrow vs on-goal promise with no date | on-goal undated one shown; the due one is hidden | due one shown (“It is due tomorrow.”) |
| G13b | Overdue off-goal promise vs on-goal undated | overdue one hidden | overdue one shown |
| G9 | Four open promises (one due this week) | 1 shown, no hint of the other 3 | 1 shown, 3 more open |
| G14a | Chat tomorrow vs promise due today | prep → commitment | commitment → prep |
| G14b | Chat in 3 days vs overdue promise | prep → commitment | commitment → prep |
| G14c | Chat tomorrow vs on-goal undated promise and practice point | commitment → practice → prep | prep → commitment → practice |
| G7 | Career fair yesterday, two people added, nothing written | quiet | “What stood out at Fall career fair?” |

