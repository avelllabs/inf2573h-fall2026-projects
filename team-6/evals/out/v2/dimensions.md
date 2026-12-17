# GRID recommendation scorecard (automated, by dimension)

Dataset: 26 scenarios, 23 recommendations shown. Fixed clock 2026-11-20T20:00:00.000Z. Each dimension stands alone; there is no overall score. Human usefulness is measured separately (Layer 2).

## Grounding (hard requirement)

- Pass: 23/23 (100%)
- **G5 Conflicting records are not reconciled** (confirmed by test; robustness: "does not push a thank-you promise when the follow-up is already marked sent"; dataset s19). GRID pushes “send a thank-you note” although the follow-up for that conversation is marked sent. Each claim is grounded, but the combination asserts something the records contradict. _Proposed, not implemented:_ Before showing a promise whose text matches a completed signal on the same conversation (follow-up sent), ask “Already done?” rather than nudging.

## Explanation

- Reason cites the user’s own evidence and does not just restate the title: 23/23 (100%)
- **G4 Vague promises rank like specific ones** (confirmed by test; robustness: "a vague promise ranks below a specific one"). “I will follow up” scores the same as a promise with an object and a date, and is shown verbatim. _Proposed, not implemented:_ Add a small effort/clarity penalty for promises with no object or date, and phrase the explanation as “You said you’d follow up with Jordan; want to make it specific?” No invented detail.

## Timing

- “Why now” gives a time or relevance reason: 23/23 (100%)
- Says honestly that it is not urgent: 0
- Passes (reason given, not a repeat): 23/23 (100%)
- **G10 A user-set rhythm always interrupts the day after** (hypothesis; boundary: rhythm 30 vs 31 days). A reconnect with no open thread scores ~2.0 one day past the rhythm, so it always clears the quiet line immediately. The rhythm acts as a hard alarm, not a soft signal. _Proposed, not implemented:_ Keep it in the on-demand list, not as an interruption (see engagement policy). Revisit the score only if reviewers call it mistimed.
- **G11 The user’s own “try next” fades after about six days** (hypothesis; boundary: try-next 5.5 vs 6.5 days). Without an upcoming chat, a reflection’s “try next time” drops below the quiet line around day 6. Defensible, but the number is a side effect of weights, not a decision. _Proposed, not implemented:_ Leave as is; state it as a hypothesis in the presentation and let human timing scores decide.

## Restraint (vs. team expectation written before output)

| | GRID quiet | GRID showed something |
|---|---|---|
| Team: should stay quiet | 8 | 0 |
| Team: should recommend | 2 | 16 |

- s15: team expected recommend; GRID stayed quiet
- s21: team expected recommend; GRID stayed quiet
- **G3 A chat that just happened goes silent** (confirmed by test; robustness: "a planned chat that has just passed prompts capture"; boundary 0.6 days past). Prep stops 12 hours after the scheduled time and nothing replaces it, at the moment capture matters most. _Proposed, not implemented:_ Add a "Did this happen? Capture it while it’s fresh" candidate for planned chats 0.5–3 days past with no notes. Grounded in the user’s own plan; one item, dismissible.
- **G6 Old promises vanish at 30 days instead of fading** (confirmed by test; boundary: promise 29.9 vs 30.1 days; dataset s15). A promise to a mentor drops from 100% eligible to gone in one hour. In s15 the user still owes their mentor an update and GRID says nothing. _Proposed, not implemented:_ Replace the hard cut-off with decay plus a one-time “Still relevant?” check at 30 days, so the user decides whether to keep or close it.
- **G7 No candidate after an event where people were met** (hypothesis; dataset s21 (career fair yesterday)). GRID stays quiet the day after a career fair with three new contacts; the candidate set has nothing for “just met people”. _Proposed, not implemented:_ A single contextual prompt right after an event capture (not a later nudge): “Plan a chat with one person you met?”. Only when the user logged the event.

## Personalisation

- Replacing the user’s goal, interests and focus with an unrelated profile changed what GRID showed in 1/16 (6%) scenarios that showed anything.
- Low sensitivity is partly right (time-bound items like tomorrow’s chat should win whatever the goal) and partly the G1 floor. Read with the robustness tests, not alone.
- **G1 Goal does not reorder planned chats** (confirmed by test; robustness: "same user, different goal"). Prep gets goal fit = max(0.6, word overlap), so every planned chat scores at least 0.6 and two chats tie whatever the user is working toward. _Proposed, not implemented:_ Drop the 0.6 floor and let goal fit come from overlap with the user’s own goal and focus, keeping timeliness as the main driver. A planned chat still surfaces; the floor only erased goal differences.
- **G8 Hiding a suggestion does not teach GRID about that kind** (hypothesis; dataset s07). Dismissal is per item. A user who hid a follow-up nudge still gets the next one. _Proposed, not implemented:_ Wait for human results. If reviewers mark it repetitive, lower novelty for a kind after two hides within 14 days, and say so in the explanation.
- **G12 The stated goal barely changes what GRID shows** (confirmed by test; scorecard: unrelated goal, interests and focus changed the output in 1 of 16 scenarios). Personalisation comes almost entirely from records (who, when, what was promised), not from what the user says they are working toward. Good for groundedness; weak for “growth through conversations”, because the goal rarely decides between candidates. _Proposed, not implemented:_ Fix G1 first, then re-measure. If still low, let goal and focus break ties between same-urgency items and say so in “why” (“closest to your goal: …”). Do not let goal invent candidates.

## Ranking

- Measured by pairwise robustness tests (`tests/robustness.test.ts`): same user with different goal, old vs new goal promise, focus vs non-focus practice, fresh vs stale reflection, vague vs specific promise.
- **G2 Two chats in the same week compete for one slot** (confirmed by test; robustness: "two chats in the same week both stay visible"). One-per-kind holds the second prep as same-kind, so a user with two chats this week sees only one. _Proposed, not implemented:_ Allow two prep items when both chats fall within 48 hours, still inside the cap of three. Diversity should not hide a second time-bound commitment the user made.
- **G9 Only one of several open promises is visible** (hypothesis; dataset s11). One-per-kind shows one of four promises with no hint that three more are open. _Proposed, not implemented:_ Keep the cap, add “+3 more open” linking to the list. Presentation, not ranking.
