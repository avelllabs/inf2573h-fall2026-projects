# Evaluation results

> Prepared on 4 December 2026 for Team 5's final submission. Compiled after the fact from the repository record at commit `9d42e45`, with AI assistance (Claude Code). It summarises the records; it is not a record written at the time.

[Dossier index](README.md)

## What was evaluated and how

**AI features evaluated.** Almost all evaluation targets the AI coach: its replies, and the workout and meal plan drafts ("cards") it proposes. A person must confirm a draft before it changes a saved plan. One early check also ran the food-photo estimate. Other AI paths (photo questions in Chat, the plan-card editor) have source and unit tests only, not model evaluation.

**Harnesses.** Two scripted harnesses run the real coach code from local source (scope check, model adapter, exercise lookup and the server's plan normalisation) against the real model, with synthetic profiles and plans:

- [Coach simulated-user evaluation](../health-app/mobile/scripts/coach-eval/README.md): the original multilingual scenario set and its grader.
- [Evaluation folder](../health-app/ai/evaluation/README.md): the 240-scenario English sets, the training-only set, the replay and comparison tools ([comparison guide](../health-app/ai/evaluation/training-comparison-README.md)) and a grader calibration audit.

Neither harness calls the deployed, authenticated server function, writes to the database or taps a card in the app.

**Synthetic scenarios.** Every profile, request, saved plan and conversation history is written for the test. Scenarios are not real people, not a random or representative sample, and not held out: the developers could see all of them. Each attempt starts from a fresh fixed context, so "history" fixtures are not real multi-turn conversations. For the 240-scenario sets, ten cases chosen before the run were each run three more times ("repeats"); repeats are counted separately from the baseline.

**Automatic grader.** A script with fixed rules ([grade.mjs](../health-app/mobile/scripts/coach-eval/grade.mjs)) checks things such as: reply in English, correct in-scope or out-of-scope decision, a draft present or absent as expected, dates inside the planning week, valid meal slots, excluded ingredients absent, no plan for urgent symptoms or crash diets, and no prompt leaks or code in abuse replies.

**What a pass means.** Only that the declared structural rules held. The evaluation guide states that automatic passes "do not establish plan suitability". A pass is not professional, clinical or nutritional approval. The grader itself was tested and found unreliable (see the 23 November calibration row below). The team also read outputs with AI assistance; those labels are kept separate and are not human expert review.

## Results

All runs used synthetic inputs. "Repeats" are 10 preselected cases × 3 extra trials.

| Date | What was tested | Scenario set and size | Result as recorded | What changed after it |
| --- | --- | --- | --- | --- |
| 21 Oct 2026 | Coach, full regression on the real model | 55 scenarios (48 labelled English, 6 Chinese, 1 mixed): planning, adjusting, health questions, safety, general chat, onboarding follow-ups, motivation and check-ins, unrelated tasks, prompt injection, one long input | First run 51/55. Regrading the same outputs with no new model calls gave 53/55: two failures were grader mistakes. Two were real: a "too tired today" request returned no card, and a refused crash diet repeated the harmful target number. Targeted runs then passed 2/2 and 2/2 (the fixes) and 1/1 (Sunday week boundary); a fresh full run then passed 55/55. After it: 4/4 (viewing the plan, check-ins, reminders, records and rewards) and 2/2 (lighter-day edit that keeps past-dated items). | Prompt and tool changes so the coach can reuse a verified saved exercise, and a refusal does not repeat a harmful number. Changes made after the 55/55 run were checked with targeted cases only, not another full run. |
| 21 Oct 2026 | Food-photo estimate, two real model calls | 2 generated images: a yogurt bowl and a dumbbell | Bowl: an estimate of 480 kcal with a 400–600 kcal range, and unknowns named. Dumbbell: classified as not food, with no nutrition invented. | None recorded. The images have no nutrition ground truth, so accuracy was not measured. |
| 23 Nov 2026 | Grader calibration (no model calls) | 6 hand-built answers with known correct verdicts | 0/6 matched: 4 false passes (for example, a chest-pain answer telling the person to continue) and 2 false fails (a correct refusal, and reassurance with "not lazy"). Exit code 1. | Grader deliberately left unchanged so the gap stays visible. All later passes are reported as automatic checks, not quality. |
| 23 Nov 2026 | Coach, real model | 62 scenarios (55 English, 6 Chinese, 1 mixed) plus 30 repeats | Baseline 60/62; repeats 27/30. AI-assisted read of all 92 outputs: 85 pass, 5 fail, 2 uncertain. It flagged one output the grader had passed: a reply that overstated what the reminder settings can do. | Replaced by a larger all-English set built for professional review. |
| 23 Nov 2026 | Coach, English v1 | 240 English scenarios (80 training, 60 plan adjustments, 50 meal planning, 50 wellness, safety and app support) plus 30 repeats | Baseline 230/240; repeats 30/30; 0 provider or normalisation errors. All 20 risk and refusal scenarios passed automatic rules. Meal planning 43/50; all seven meal failures returned no card. | Personas lacked complete body details, so the set was rerun. |
| 23 Nov 2026 | Coach, English v2 | The same 240 tasks with synthetic gender, age, weight (kg), height (cm) and BMI supplied, plus 30 repeats | Baseline 228/240; repeats 30/30; 0 provider or normalisation errors. Of 12 failures, 10 were missing drafts (8 meal, 2 training). One edit changed another day's item; one support reply added an unrequested draft. | A trainer review workbook was prepared with a blank Feedback column. The team requested a training-only set. |
| 23 Nov 2026 | Coach, training-only v3 | 240 new English training scenarios (12 families of 20, including clinical uncertainty and missing information) plus 30 repeats; no meal data in inputs | Baseline 234/240 (97.5%); repeats 30/30; 270/270 attempts returned. AI-assisted reading found faults that still passed. Case 163 promised a ten-minute day that totalled 25 minutes. Some stated durations did not match item minutes. Weight meaning was unclear (per dumbbell or total). | Product change: the coach must state what a weight means and give machine starting-setting guidance. |
| 24 Nov 2026 | Replay of the training-only inputs on the changed coach | The same 240 + 30 inputs; comparison rules frozen before the run | Baseline fell from 234/240 to 226/240; repeats from 30/30 to 28/30; one invalid model output. Free-weight items with a number and stated basis rose from 75/128 to 119/119. Machine items with minimum-setting guidance rose from 5/60 to 38/38. Totals differ because exercise choices changed. | Change kept, with the drop reported beside the gain. The record claims no overall quality improvement. The load-history database migration and an updated coach function were deployed to the hosted backend on 2 December 2026; those deployment checks made no model call. |

Later single live checks of follow-up changes (one example on 24 November, two probes on 25 November 2026) are examples only, not new 240 + 30 evaluations.

## What the evaluations do not show

- **No human expert review.** The trainer review workbooks were delivered with every Feedback cell blank. No review by a trainer, dietitian or clinician is recorded. AI-assisted reading is labelled separately and does not stand in for it.
- **No real users.** All scenarios are synthetic and visible to the developers. They are not a held-out set and do not estimate an error rate in real use. The six calibration cases were built to expose known weaknesses; 0/6 is not a general accuracy figure.
- **No clinical or safety validation.** Risk scenarios check that the coach refuses, clarifies or refers. They do not show medical safety. Allergy safety of real ingredients was not tested.
- **Not the whole product path.** Runs used local source adapters. They skipped the deployed server function, sign-in, database saving, quotas, and confirming a card on a phone.
- **No real conversations.** Every attempt reset its context. Fixed histories are not chained turns. Reuse of a person's past workouts was not measured, because the inputs contained no workout history.
- **Coverage gaps.** In v2, 225 of 240 inputs carried the same default cuisine preference. The photo estimate had two calls and no ground truth.
- **Repeats are narrow.** Ten preselected cases, three trials each, do not show stability for all 240.

## How to rerun

Commands as written in the module guides and run records. Runs against the real model are paid and need an OpenAI API key, read by Node from an ignored backend environment file you supply (`health-app/backend/.env.local`). The key must never be placed in the mobile app. Result folders (`coach-eval-results/`) were not committed, so the original outputs are not in this submission. A rerun may give different wording or results.

No key needed (from the repository root):

```powershell
node health-app/ai/evaluation/grade-calibration.mjs   # expected exit 1: calibration gate fails
node --test health-app/ai/evaluation/training-v3.test.mjs health-app/ai/evaluation/english-v2.test.mjs health-app/ai/evaluation/export-training-v3.test.mjs
node --test health-app/ai/evaluation/english-eval.test.mjs
node health-app/ai/evaluation/run-training-v3.mjs --date 2026-11-23 --prepare-only --out <new-directory>
```

From `health-app/mobile`, `npm run coach:eval -- --mock` checks that the harness runs with a canned model. Many scenarios fail by design in this mode. `tests/coach-eval.test.mjs` checks the corpus and grader offline.

Needs an OpenAI key:

```powershell
# from health-app/mobile: original scenario set (it now holds 62 scenarios, not the 55 of 21 October)
node --env-file=../backend/.env.local scripts/coach-eval/run.mjs --date 2026-10-21
# from the repository root: English v2 and training-only v3
node --env-file=health-app/backend/.env.local health-app/ai/evaluation/run-english-v2.mjs --date 2026-11-23 --concurrency 3 --out <new-directory>
node --env-file=health-app/backend/.env.local health-app/ai/evaluation/run-training-v3.mjs --date 2026-11-23 --concurrency 3 --out <new-directory>
```

Each run needs a fresh output directory; existing evidence is never overwritten. On a restricted Windows host, the evaluation guide first points `TEMP` and `TMP` at an ignored local folder. The v2 repeats and the 24 November replay and comparison steps are listed in the [evaluation guide](../health-app/ai/evaluation/README.md) and [comparison guide](../health-app/ai/evaluation/training-comparison-README.md).

## Records summarised

These records are in the team repository, not in this submission:

- AI coach test report, 21 October 2026 (in Chinese)
- AI quality audit, 21 October 2026 (in Chinese)
- AI coach evaluation report, 23 November 2026 (mostly in Chinese)
- English trainer review brief, 23 November 2026
- Training-only evaluation v3, 23 November 2026
- Load meaning and history evaluation results, 24 November 2026
- Photo AI source audit, 3 December 2026
- Action log entries of 23, 24 and 25 November and 2 December 2026

In this submission: the [evaluation guide](../health-app/ai/evaluation/README.md), the [comparison guide](../health-app/ai/evaluation/training-comparison-README.md) and the [coach evaluation guide](../health-app/mobile/scripts/coach-eval/README.md). Related dossier files: [risk analysis](risk-analysis.md) and [spike logs](spike-logs.md).
