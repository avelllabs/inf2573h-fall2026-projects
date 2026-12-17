# Recommendation policy V2 → V3

Same inputs, fixed clock 2026-11-20T20:00:00.000Z. V2 is the frozen copy in `evals/baselines/recommend-v2.ts`; V3 is `src/lib/recommend.ts`. Dimensions are reported separately; there is no overall score.

## Across the 26-scenario dataset

| | V2 | V3 |
|---|---|---|
| Recommendations shown | 23 | 23 |
| Grounding: every shown item’s evidence resolves | 26/26 | 26/26 |
| Restraint: show/quiet matches the team’s prior expectation | 24/26 | 24/26 |
| Stays quiet where the team expected quiet | 8/8 | 8/8 |
| Never more than 3 | yes | yes |

### Output changed in 4 of 26 scenarios

- **s09 Busy week**
  - V2: [prep] Your chat with Grace is tomorrow; [commitment] Send Jordan the article on design critiques; [practice] Practise the point from your last session
  - V3: [commitment] Send Jordan the article on design critiques; [prep] Your chat with Grace is tomorrow; [practice] Practise the point from your last session
- **s15 Same gap, no rhythm set**
  - V2: quiet
  - V3: [commitment] Still relevant?
- **s19 Conflicting signals**
  - V2: [commitment] Send Jordan a thank-you note
  - V3: quiet
- **s24 Interview prep with a recruiter**
  - V2: [prep] Your chat with Lena is tomorrow; [practice] Practise the point from your last session
  - V3: [practice] Practise the point from your last session; [prep] Your chat with Lena is tomorrow

## Goal sensitivity (G1, G12)

Swap the user’s goal, interests and focus for an unrelated profile (nurse practitioner, Health). Does what GRID shows change?

- V2: changed in 1/16 scenarios that showed anything.
- V3: changed in 3/16.
- Changing is not automatically good: tomorrow’s chat should stay first whatever the goal. What matters is that goal now orders items of similar urgency.

## Targeted probes

| Gap | Dimension | Situation | V2 | V3 |
|---|---|---|---|---|
| G1 | Ranking / personalisation | Two chats in 4 days; the user’s goal changes to investment banking: which prep is first? | UX chat first (ignores the new goal) | banking chat first (follows the goal) |
| G3 | Post-conversation | Planned chat was yesterday, no notes | quiet | “Did your chat with Priya happen?” |
| G5 | Conflicting records | Thank-you promise open, follow-up marked sent | nudged to send it again | suppressed (already-done) |
| G5b | Conflicting records | Ambiguous: “follow up with Priya about the case study”, follow-up marked sent | Follow up with Priya about the case study | Already done? |
| G6 | Stale commitments | Promise to a mentor, 29 days old | shown: “Send Priya an update on my applications” | shown: “Send Priya an update on my applications” |
| G6 | Stale commitments | Promise to a mentor, 31 days old | gone | shown: “Still relevant?” |
| G6 | Stale commitments | Promise to a mentor, 45 days old | gone | shown: “Still relevant?” |
| G6 | Stale commitments | Promise to a mentor, 90 days old | gone | shown: “Still relevant?” |
| G2 | Ranking | Chats in 19h and 36h, plus a promise, a fresh reflection and practice | prep, commitment, practice | commitment, prep, prep (displaced: reflect) |
| G4 | Explanation / confidence | “I will follow up” vs a specific promise, same day | vague item titled “Follow up” | vague item titled “You left yourself a follow-up” |
| G9 | Ranking (tradeoff) | Four open promises; one is due this week but off-goal | shown: “Send Jordan my resume” | shown: “Rewrite my case study intro” |

Probe G9 shows a tradeoff introduced by the G1 fix: the on-goal promise now outranks the off-goal one that is due this week, and one-per-kind hides the due one.
