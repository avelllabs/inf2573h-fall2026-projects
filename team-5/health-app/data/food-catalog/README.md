# Canadian food composition catalog

This directory imports the real **Canadian Nutrient File 2026 (CNF)** from Health Canada. The imported snapshot contains **5,993 food composition entries, 173 nutrient definitions, 565,409 nutrient observations and 29,868 measure records**. These are ingredient/food-composition records, including some prepared foods. They do **not** establish 5,993 distinct recipes, and they do not count toward Form's 10,000-dish requirement or a current restaurant-menu count.

## Reproduce the database

Python 3.11+ with the standard library is sufficient; no provider keys or paid API are required. From this directory:

```powershell
python cnf_catalog.py download
python cnf_catalog.py import
python cnf_catalog.py audit
python cnf_catalog.py export-index
python test_catalog.py
```

`download` fetches the official public archive into `raw/cnf-2026.zip` and verifies its pinned SHA256. A changed upstream archive is rejected for review, not silently imported. `import` creates `generated/catalog.sqlite` atomically; reimporting the exact snapshot is a verified no-op that retains the original retrieval receipt. Releases are keyed by edition and content hash. An invalid new snapshot rolls back without damaging existing data.

The SQLite file and downloaded archive are local artifacts, ignored by Git. `generated/cnf-food-index.json` is a reproducible, attributed, 5,993-entry app-facing index with 13 common nutrients per 100 g, bilingual names and stable IDs. `generated/cnf-import-report.json` records actual counts and quality warnings. Neither file contains user health data.

## Query the actual records

```powershell
python cnf_catalog.py search "chicken breast"
python cnf_catalog.py search "fromage" --limit 10
python cnf_catalog.py show 1700 --measure-code 415
python cnf_catalog.py show 7215 --grams 167
```

`show` returns all available source nutrients, original decimal text, source units, source-method code/description, observation metadata, record update dates, derived portion amounts and supported Canadian daily-value calculations. `--grams` means **edible grams**, never total purchase weight. `--measure-code` accepts only known positive type-6 edible measurements for that exact food. The 2026 measure value is already grams: 250 ml of food 1700 is **257.819 g**, not 25,781.9 g. Refuse and yield rows remain in the database but cannot be selected as servings. Cooking is not simulated by multiplying raw-food nutrients by a yield percentage.

Canadian Daily Values are the current table published **October 20, 2022**, as verified October 9, 2026. The reference file explicitly selects **adults and children aged 4+**; it is not a personalized intake prescription or retail-label formatter. The file retains all 33 reference entries; automatic percent calculations cover only mapped nutrient definitions. Vitamin-equivalence cases without a verified mapping return `null`. Saturated-plus-trans fat requires both values. There is no invented Canadian protein/carbohydrate %DV. Display rounding and a compliant Nutrition Facts label layout are separate work.

## Source fidelity and quality

- Nutrient amounts are per **100 g edible portion**, not per serving. Each source decimal string is preserved alongside a numeric column for queries. Portion and percent calculations use `Decimal`; source values are never overwritten with rounded or derived values.
- Missing observations remain absent/`null`; an actual source zero remains zero. Source codes distinguish analysis, imputation, calculations and assumed-zero data. Do not describe every value as laboratory measured.
- English/French descriptions, aliases, comments, scientific name, group, USDA linkage and source-level/record-level dates are retained. A 2026 publication may contain nutrient observations last updated in earlier years. A Canadian market dataset does not establish a dish's country of origin.
- The pinned official archive references **measure code 1116 once without a matching Measure_Name record**. The raw measure row is retained and reported in the import audit, while the serving selector excludes it. No label or weight interpretation is fabricated. Other declared relational links and SQLite integrity are checked.
- Dish identities, recipe versions, measured ingredients and chain-menu products are separate entities. Never fill unknown dish nutrition from an unrelated similarly named CNF item or count serving sizes/brands/preparation variations as distinct world dishes.

## Provenance and reuse

- [Health Canada CNF overview](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/nutrient-data/canadian-nutrient-file-about-us.html)
- [Official 2026 dataset and resource metadata](https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109)
- [Official bulk archive](https://open.canada.ca/data/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109/resource/019f2a90-e3a9-489d-b6e1-f74f4ba1d006/download/cnf_fcen_all-files-data_2026.zip)
- [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada)
- [Canadian Table of Daily Values](https://www.canada.ca/en/health-canada/services/technical-documents-labelling-requirements/table-daily-values/nutrition-labelling.html)

The portal identifies the dataset licence as `ca-ogl-lgo`, publication May 14, 2026, and metadata modification October 4, 2026. The CNF guide permits commercial/non-commercial reuse with attribution, diligence and preservation of nutrient values; quantities may be expressed for different serving sizes. Use the attribution in `source_releases`: **Canadian Nutrient File, Health Canada, 2026. Contains information licensed under the Open Government Licence - Canada.** No Health Canada endorsement is implied. The archive's exact SHA256 is `f5faad8977ee6bbdd9d69c8649077cacd87d8658ad200509a4047db1e29edcdd`; every CSV also has a stored SHA256 and row count.

## Verification and integration boundary

Ten Python tests pass against the actual downloaded archive: complete import/counts, integrity, idempotency, archive-change rejection, rollback, exact decimals/dates, missing-versus-zero, grams/measure conversion, combined-fat %DV, bilingual bounded search and honest export counts. The generated SQLite database is imported locally. **No Supabase catalog migration, bulk upload or mobile search integration is claimed by this module.** Cloud publishing should expose bounded catalog queries through read-only grants/RLS and keep import credentials server-side; it must not expose personal records or let clients edit source observations.


## Authenticated food lookup and Canadian table normalization

The new [food lookup release](LOOKUP.md) provides a server-only normalized table for all 5,993 CNF entries, alongside 876 distinct Canadian menu entries and 21,206 verified edible serving conversions. It exposes bounded English/French search, selected-food portions and exact barcode lookup through `food-lookup`, without bundling the full catalog into the mobile application. All 13 core nutrient amount fields exist for every entry; source omissions remain `null`. Follow the release guide for reproducible export, units, source attribution, barcode limitations and deployment requirements. The earlier integration-boundary paragraph records the state before this release.
