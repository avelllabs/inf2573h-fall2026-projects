# V3 eval: V1 vs V2 vs V3

An independent black-box eval of Grid's four AI features, run on all three versions:

- **V1:** the team's Grid (`main`)
- **V2:** the eval-driven rewrite (`grid-v2`, PR #20)
- **V3:** V2 plus team feedback and fixes for V2's failures (`v3-team-feedback`)

| | V1 | V2 | V3 |
|---|---|---|---|
| Checks passed (of 133) | 93 (70%) | 112 (84%) | 133 (100%) |
| Hard failures (of 59) | 10 | 2 | 0 |
| Inputs passing every check (of 38) | 12 | 22 | 38 |

Online report: https://claude.ai/artifact/NxHjdbqUgD8dJAssZMkYPr. Team feedback changes: https://claude.ai/artifact/Efd9ekZdVmL1TB4biScZtB

Or open `report.html` in a browser for the full write-up: every rubric line, every case side by side, and the limits.

## Files

- `dataset.ts`: the 38 inputs (prep 12, notes 10, practice 8, Home 8).
- `gold.json`: expected answers the graders check against.
- `run.ts`: runs every input through one version and saves the traces.
- `grade.py`: 19 pass/fail code graders; writes `results.json`.
- `traces/`: saved outputs for V1, V2 and V3.

## Re-run

From the app folder of the version you want to test (no API key, uses the sample AI):

```sh
cd "Final product - Grid"
NODE_OPTIONS="--conditions=react-server" npx tsx ../docs/v3-eval/run.ts v3 ../docs/v3-eval/traces/v3.json
python3 ../docs/v3-eval/grade.py
```

## Caveats

V3 was fixed after seeing these failures, so 100% here is expected, not proof. Before claiming it, write 10 to 20 new inputs, have three teammates label 20 traces to check the graders, and run with the live model five times per input.
