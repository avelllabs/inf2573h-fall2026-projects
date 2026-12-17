# Usability testing

We ran an unmoderated online study of Sketch 2 and Sidekick from November 26 to December 7, 2026. Testers used the live demo on their own phones, with no account.

Asia built the study into the app at `/study`, along with Sidekick itself. It runs on its own: it walks each tester through consent, the questions and tasks, assigns the voice order at random, records answers and timings, and builds the results page and CSV export. This is the version that went out to 18 testers for feedback.

| File | What's in it |
| :-- | :-- |
| [`method.md`](method.md) | How the study worked: consent, 12 questions, 5 tasks, two blind Sidekick calls, last questions |
| [`results.md`](results.md) | Every count and score from the results export |
| [`comments.md`](comments.md) | What testers wrote, grouped by theme |
| [`data/results.csv`](data/results.csv) | The answer counts as a spreadsheet |

## Two sets of numbers

Our final presentation used a snapshot taken when **17 of 18** testers had finished. The results export (December 7) has all 18. The headline findings below use the presentation's numbers. Anything marked *export* comes from the later 18-tester export.

## What we found

1. **People will share private limits.** 13 of 17 were comfortable sharing their budget and dealbreakers. That's the core of Sidekick.
2. **Planning is the part people want.** 7 of 17 picked Plan with Sidekick as the part they'd use most, more than any other part (*export*: 8 of 18).
3. **People leaned toward the friendlier voice, but it's not proven.** We gave Sidekick two voices, a neutral Concierge and a casual, warm Friend, and tested which one people preferred. Each tester planned twice, once with each voice, in a random order and without being told which was which. On the first call, 78% of the Friend's picks were accepted against 63% of the Concierge's, and the Friend scored higher on every rating. After both calls, 10 of 17 chose to keep the Friend. But 12 of 17 kept whichever voice they heard first, and with 17 testers a coin toss gives 10 or more about a third of the time (p = 0.63). Promising, not proven.
4. **Many prefer a form to a call.** 11 of 17 leaned toward a form. Comments say it's hard to get everyone on a call at once. The form link is now the default.
5. **Timing stalls plans more than deciding does.** What stalls a plan: timing (7), cost (5), no one decides (2).
6. **Distance is a hard limit.** 11 of 17 would travel 30 minutes at most.
7. **The event page hides the basics.** Testers got the start time right only 18% of the time and the price 29% of the time (*export*), even though 89% said they finished the task.
8. **The map needs work.** Testers couldn't find food places, and blue dots drifted when the map moved.

## Limits

- 18 testers, mostly friends and classmates. Not a random sample.
- Unmoderated: "completed" means observed in the app or self-reported (see `results.md`).
- The natural ElevenLabs voice failed during the study, so testers heard the browser's built-in voice for both personas.
- Comments are shown as typed, with names, contact details and amounts removed and no link to any tester. Three remarks that were offensive or about a team member were removed or trimmed.
