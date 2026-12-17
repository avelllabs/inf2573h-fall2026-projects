# Exercise and equipment reference catalog

`catalog.json` is a real, curated reference catalog, version **2026-10-09.1**, checked October 9, 2026. It contains **60 common exercises, 24 equipment types, 19 muscle groups, 60 source records and 8 exact activity/MET references**. Exercise modes are 44 strength, 8 cardio, 5 mobility and 3 mixed. [The import report](generated/import-report.json) records the actual local database counts and integrity checks.

The names, Chinese labels, compact cues and classifications are Form editorial content informed by linked primary references. `editorial_reviewed` means the implementation's source and wording review; it does **not** mean a clinician or certified trainer has approved an individual program. Primary/secondary muscle labels describe focus and assistance, not measured activation percentages. Mobility labels identify tissues moved or stretched; they do not claim those muscles are being strengthened. The catalog is a reference library, not a personal prescription.

## Reproduce and query

Python 3.11+ with the standard library is sufficient. From this directory:

```powershell
python catalog.py validate
python catalog.py import
python catalog.py audit
python test_catalog.py
python catalog.py search "深蹲"
python catalog.py search "" --mode strength --equipment cable_machine --muscle triceps
python catalog.py search "" --bodyweight-only
python catalog.py show barbell_bench_press
python catalog.py --version 2026-10-09.1 show stationary_bike_50w
python catalog.py export --output generated/catalog-export.json
```

The importer creates `generated/catalog.sqlite`, a local Git-ignored SQLite artifact. It validates the complete JSON first, then commits the new release and its relationships together. Reimporting the same semantic content is a no-op that retains the original import time. Formatting changes do not create a release. A changed payload under an existing version is rejected: increment `catalogVersion` and retain the prior version for historical plan references. A failed import rolls back the new release.

Search supports English/Chinese, training mode, required equipment and involved muscles, with literal bound parameters and a maximum of 100 results. `--bodyweight-only` means no dedicated equipment in `equipmentIds`; floor, wall or other ordinary environmental supports may still be described in cues. An equipment list means **all listed equipment is required**, not alternatives. A filter for one item does not certify that the user owns all equipment for that exercise.

## What the sources establish

- **Technique and movement context:** individual [ACE exercise pages](https://www.acefitness.org/resources/everyone/exercise-library/), [NASM exercise references](https://www.nasm.org/resource-center/exercise-library), [Mayo Clinic](https://www.mayoclinic.org/healthy-lifestyle/fitness/in-depth/strength-training/art-20046031), NHS exercises and manufacturer instructions are linked by source ID. Exact variants matter: the machine shoulder press is the close-grip version, and the high row is chest-supported. Manufacturer placards and settings take priority over generic setup cues.
- **Adaptations:** the anchored band row adapts cable mechanics using ACE's explicit discussion of cable-to-band substitutions; the dumbbell Romanian deadlift adapts the referenced barbell hinge mechanics. Their `sourceNotes` identify this editorial step. They are not misrepresented as exact source recipes for an exercise.
- **Energy:** the [2024 Adult Compendium](https://pacompendium.com/adult-compendium/) supports activity codes and MET scenarios for ages **19–59**. It does not provide the catalog's technique cues. Cardio `sourceNotes` make that distinction explicit; rowing also cites Concept2 technique and treadmill setup cites Life Fitness safety instructions.
- **Safety:** the shared stop notice references [University Hospitals Sussex NHS](https://www.uhsussex.nhs.uk/resources/cardiac-rehabilitation/). Exercise-specific cues cover control, comfortable range, support and relevant equipment concerns. They do not diagnose pain or clear a user's medical restrictions.

All source records retain URL, publisher, checked date, rights and usage scope. ACE/NASM/Mayo/manufacturer content is **not treated as an open exercise dataset**. No third-party instruction bodies, photos, videos, logos or illustrations are bundled. The brief bilingual cues are independently authored, not translations of source passages. [ACE's terms](https://www.acefitness.org/legal/terms-of-use/) do not grant general commercial reuse of its library. The [Compendium's published usage terms](https://pacompendium.com/) explicitly permit commercial use with citation and require retaining MET values and activity distinctions. No source endorses Form.

## Energy and prescription boundaries

Aerobic and anaerobic pathways overlap; mode describes a training purpose, not an exclusive energy source. Intensity, duration and recovery affect their contribution ([Gastin, 2001](https://pubmed.ncbi.nlm.nih.gov/11547894/)). The eight MET rows retain speed, grade, power or effort conditions. An empty `energyReferenceIds` is unknown/unmapped, never zero expenditure. No broad resistance-training MET has been assigned to individual strength repetitions.

With an explicitly selected matching reference, known body mass and duration, the Compendium convention yields **gross estimated kcal = MET × kg × minutes / 60**. It includes resting expenditure, is not an individual measurement and is not a per-repetition value. The importer does not make age eligibility assumptions or automatically combine different activity categories. Missing mass/time and incompatible conditions must remain unestimated. The source JSON contains no prescribed sets, repetitions, load or rest; those belong to a separately confirmed plan with exercise ID and catalog version.

## Verification and integration

Eleven Python tests cover the full catalog, source/relationship validation, exact MET values, absence of fabricated calorie defaults, immutability, idempotency, transaction rollback, bilingual/injection-safe search, historical-version lookup, export round-trip and detection of same-count relationship tampering. The local audit checks SQLite integrity, foreign keys, content hashes and relationship contents.

The catalog is integrated into the mobile workout-plan editor. Users can search in English or Chinese, filter by equipment and muscles, read equipment setup, form and safety cues, and add activities with optional sets, repetitions, rest, load, side and duration. The [shared adapter](../../shared/exercises.ts) bundles this same JSON for the mobile library and coach tool; browsing does not depend on a live database request. The [editor](../../mobile/src/components/WorkoutPlanEditor.tsx) saves confirmed manual changes through the [mobile API](../../mobile/src/lib/api.ts). See the exercise data contract for exact prescription bounds.

The immutable release is also deployed to Supabase in `public.exercise_catalog_releases` and `public.exercise_catalog_entries`, with read-only client grants and RLS. The applied migration is `20261009204520_exercise_catalog_plans.sql`. Its `public.save_workout_plan` RPC checks authentication, ownership, catalog references and expected plan version, accepts identical retries, and retains the legacy `save_plan` route. This does not create completed activity logs or rewards. The SQLite importer itself still performs **local import/export only**: `generated/catalog.sqlite` is a local artifact, not the database used by the app or a cloud synchronization service.

The deployed coach includes a real Responses API `search_exercises` function tool, implemented in [exercise-tools.ts](../../backend/supabase/functions/coach/exercise-tools.ts) and [provider.ts](../../backend/supabase/functions/coach/provider.ts). Each turn allows at most one read-only lookup returning up to 12 entries, and at most three model calls including scope classification. New exercise references must come from that lookup; verified references already in saved plans or pending drafts may be retained. AI changes remain proposals until the user confirms them.

Integration verification includes 136 passing JavaScript/SQL tests and a rollback-only live database check with two synthetic users; the synthetic users were absent afterward. Provider behavior was checked with mocked Responses API tests, and an unauthenticated deployed endpoint returned HTTP 401. These checks do **not** establish a successful live authenticated AI conversation. Coach version 6 is ACTIVE with exact runtime-source readback. Unfiltered search includes all four training modes within its first 12 results. Final TypeScript/lint and Web/iOS/Android JavaScript exports passed; evidence is recorded in ACTION_LOG.md.
