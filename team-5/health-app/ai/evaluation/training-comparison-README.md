# Exact-input load-history comparison

This additive replay/comparison uses the original training-only v3 manifest: 240 English inputs and the same 30 additional trials. The original corpus, protocol, runner and result files remain intact. Production adapters can change; input message, context, history, trial order, grader and catalog cannot. Source hashes disclose the implementation changes rather than pretending all source hashes match.

`load-history-comparison-criteria-v1.json` defines the criteria before candidate inference. The replay saves its hash and comparator source hashes. The comparator rejects changed criteria, modified inputs, incomplete/repeated attempts, mock outputs, missing checkpoints, final/checkpoint disagreement, frozen-source differences, and recorded source drift.

## Preparation and replay

Commands below are shown from the repository root. Absolute script/data paths also work from another current directory. Outputs must be fresh empty directories; no baseline files are overwritten. Node and the mobile package's installed TypeScript are required.

```powershell
node health-app/ai/evaluation/replay-training-v3.mjs --baseline health-app/mobile/coach-eval-results/training-240-v3-20261123/full --date 2026-11-23 --out health-app/mobile/coach-eval-results/load-history-preparation --prepare-only
```

Preparation imports actual production modules and verifies all 240 input hashes and 270 trials without reading a provider key or making provider calls. It is not an executed evaluation. A restricted Windows host may need `TEMP` and `TMP` set to an existing ignored workspace temporary directory because Node must import the transpiled modules.

Only after live inference is authorized, invoke the same script with a different fresh output directory and omit `--prepare-only`, using the previously approved server-side credential setup. No key belongs in this README, mobile configuration, command text or source. `--mock` checks transport wiring only; it cannot produce accepted comparison evidence. `--only` can prepare or execute a bounded smoke run, but the full comparator requires all 270 attempts. Exit 0 means the retained automatic checks passed, 1 means at least one failed, and 2 means setup/integrity failure; none means professional approval.

The candidate uses the real `buildLoadRecommendationContext` helper for normalization's fifth argument. Its evidence comes only from the unchanged input's equipment profile, user conversation turns and request. No completed history is added to the original inputs. Raw answers are cloned before normalization; returned replies/proposals, failures, telemetry and append-only checkpoints remain available.

## Comparison output

```powershell
node health-app/ai/evaluation/compare-training-v3.mjs <original-run-directory> <candidate-run-directory> <fresh-comparison-directory>
```

- `comparison.json`: criteria; source differences; verified input parity; separate `baseline` and `repeats` summaries; all 270 paired assessments and full raw/normalized output evidence.
- `coach-review-rows.json`: `{columns, baseline, repeats}`. Eight English columns retain the existing review format. G is the verbatim conversation reply, not complete JSON. H includes every normalized item, quoted prescription details where the original extractor requires them, and compact load basis/source on the item's line. Minimum-setting and clarification states refer to full guidance in the detail table. All original prose, plan instructions and metadata remain in `comparison.json` and run evidence. Same prescriptions can group across dates; same-day duplicates stay separate. Cells exceeding Excel's character limit fail rather than truncate.
- `plan-detail-rows.json`: `{columns, rows}`. Fifteen columns provide one row per candidate normalized proposal item, including preserved items. Item instructions, load guidance and plan instructions are copied completely; equipment names come from the exact catalog. Missing scalar fields say `Not provided`, never zero. These raw field absences do not imply bodyweight needs an external load.
- `comparison-rows.json`: `{columns, baseline, repeats}`. Fourteen columns show paired mechanical labels, individual check transitions, normalization changes, limitations and blank Human Feedback.
- `evidence.json`: hashes of both original run files and the frozen criteria, plus interpretation limits.

Both summary objects contain `attempts`, `outcomes`, `raw_outcomes`, `proposals:{before,after}`, `runtime_errors:{before,after}`, `normalization_changed:{before,after}`, `load_items:{before,after}`, `raw_load_items:{before,after}`, and `check_outcomes:{before,after}`. Each load side contains `free_weight`, `machine_and_cable`, and separate `bands`; each category has `total`, `positive`, `unknown`, `explicit_zero`, `numeric_with_basis`, `minimum_setting`, `effort_guided_setting`, `clarification`, and `prose_heuristic` counts. Rows include preserved items, so these are prescription counts, not independent people.

The machine actionability criterion passes only compatible numeric load+basis or explicit minimum-setting guidance. Effort-guided selection is separately counted but fails this deliberately strict criterion. Clarification is unassessable, never an actionability pass. Null means unknown; bodyweight zero does not count as missing external load. Free-weight and machine kg are never pooled. Exact catalog identity determines equipment categories; text-only items are not guessed into categories. Baseline prose matching is a bounded heuristic and matched text is retained for audit.

`improved` and `regressed` describe only the frozen checks. Mixed transitions, missing evidence, changed applicability, or changed external-load exercise/count inventory yield `unassessable`; dimension transitions stay visible. Item denominators can change when generated exercises change. More proposals are not inherently better: required proposals and expected withholding are evaluated separately. Neither withheld shape nor a numeric weight certifies safety or dose appropriateness. Normalization changes are reported separately from raw model changes; no causal attribution is claimed.

## Offline checks and history limitation

```powershell
node --test health-app/ai/evaluation/training-comparison.test.mjs
```

Focused synthetic tests cover null/zero/minimum distinctions, numeric-basis matching, equipment compatibility, clarification, denominator changes, unchanged raw evidence, hash/receipt rejection, eight-column output and blank feedback. An additional offline fixture exercises the actual completed-load filter with an owned confirmed working set, an excluded warm-up, an unconfirmed suggestion and another owner's session, then passes the resulting evidence through the production grounding helper. These are deterministic integration checks with no model/provider calls. The original 270 trials contain no completed-workout history and cannot measure live history reuse.

The existing public `npm run coach:eval` loader and runner also support the new production dependency and normalization context. That compatibility update does not rewrite historical artifacts or convert old evaluations into new results.
