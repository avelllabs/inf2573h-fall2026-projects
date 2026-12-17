# Canadian chain-menu nutrition snapshot

This starter data set contains **876 published menu entries from four Canadian chains**, checked on **2026-10-09**. It stores restaurant-reported nutrition facts, not synthetic foods, meal prescriptions or personal records. It is a local data foundation; it is not yet connected to Form's meal logging or AI recommendations.

| Chain | Imported entries | Source edition |
| --- | ---: | --- |
| Tim Hortons Canada | 346 | July 2026 Canadian guide, currently linked when checked |
| Subway Canada | 157 | October 2026 inside the current PDF; filename says 9-16-26 |
| Harvey's | 179 | Live official page; no page-wide publication date provided |
| Swiss Chalet | 194 | Live official page, including Thanksgiving 2026; no page-wide publication date provided |
| McDonald's Canada | 0 | Current source located; dynamic nutrition extraction still pending |

Counts include named sizes, components, add-ons and multi-person packs. They are not counts of complete meals and do not prove full chain/location/seasonal coverage. A menu item may disappear or change after this snapshot. “Checked on” records retrieval, not the date a restaurant reformulated a product.

## Files and source traceability

- `menu-items.json` is the canonical versioned snapshot. Each item has a chain, market, exact source name/category, serving description, nullable mass/volume, unit-specific nutrients, source ID and row/page locator.
- `sources.json` maps every source ID to the official URL, date, format, capture hash, extraction method and configuration notes. Four official nutrition documents/pages contribute numeric records; supporting help/landing links are listed separately.
- `build_catalog.py` normalizes the captured official page text and Tim Hortons PDF. It checks source line completeness, nutrient columns/units and duplicate conflicts. Only identical duplicate rows are merged, retaining both locations.
- `chain_menu_db.py` imports the snapshot into SQLite and exports JSON or flat CSV without network access. It preserves provenance and rejects missing or mismatched sources.
- `test_chain_menus.py` checks source-backed examples, missing-value handling, importer validation, SQLite integrity and JSON/CSV round trips.
- `output/` is ignored and contains locally generated SQLite/exports. The source PDFs, website artwork, full page prose and raw capture files are not committed.

Official sources: [Tim Hortons current nutrition page](https://www.timhortons.ca/nutrition-and-allergens), [its current Canadian guide](https://cdn.sanity.io/files/czqk28jt/prod_th_ca/147e592c99c865b50aca61832fa8ce3975cb0da5.pdf), [Subway Canada nutrition page](https://www.subway.com/en-ca/menunutrition/nutrition), [Harvey's nutrition](https://www.harveys.ca/en/nutrition.html), [Swiss Chalet nutrition](https://www.swisschalet.com/en/nutritional.html).

Tim Hortons' [official help article](https://help.timhortons.ca/hc/en-ca/articles/35734906287643-Where-can-I-view-the-nutrition-and-allergen-information-for-Tim-Hortons-menu-items), updated May 21, 2026, points to its live nutrition page. That page is rendered dynamically. The public Canadian content project and `prod_th_ca` dataset configured in the official website exposed the linked PDF in its Nutrition Information bullet. The guide's cover and table headings were visually checked. No private account, credentials or ordering API was used.

McDonald's [current Canada calculator](https://www.mcdonalds.com/ca/en-ca/about-our-food/nutrition-calculator.html) was located, but dynamic nutrient values could not be retrieved through the available read surfaces. Its coverage is explicitly zero. A historical PDF or third-party estimate must not be presented as the current Canadian menu.

## Units and interpretation

- `null` means unreported or not extracted; zero means the source actually reported zero. CSV represents null as an empty cell and preserves actual zero as `0`.
- Food Calories are stored as `energy_kcal`. Grams and milligrams are separate named fields. Subway's calcium/iron percent Daily Value stays in `*_dv_percent`; it is not converted into milligrams.
- Every quantity is **per published serving**, not per 100 g. Tim Hortons' named Small/Medium/Large and component labels remain intact; its guide does not provide serving masses/volumes, so these are null. We do not infer ml from a size name or convert soup/drink grams into ml.
- Exact categories distinguish otherwise identical names, such as a starter salad, main salad, sandwich, wrap, bowl and component. Family packs remain multi-person packs; this import does not divide them into estimated individual portions.
- No ingredient, vegan/vegetarian/halal or allergy suitability is inferred from nutrient values or dish names. `allergens_source_text: null` means unknown. Published declarations still do not rule out cross-contact.
- Restaurant customization changes the serving. Do not apply these numbers to a modified order without a separately sourced configuration.
- These are factual transcriptions with source links. Restaurant names and trademarks remain their owners' property; no menu photos, logos or marketing descriptions are included. A reusable source license was not supplied by these pages.

## Local import and export

Python 3.10+ is sufficient for SQLite import/export and tests; no application dependency is added. From this directory:

```powershell
python chain_menu_db.py import --database output/chain-menus.sqlite
python chain_menu_db.py export --database output/chain-menus.sqlite --format csv --output output/chain-menus.csv
python chain_menu_db.py export --database output/chain-menus.sqlite --format json --output output/chain-menus.json
python -m unittest discover -s . -p "test_chain_menus.py"
```

An existing database is left alone unless `--replace` is supplied. The refresh replaces only the explicitly selected local SQLite snapshot; it never modifies Supabase or account records.

Verified on October 9, 2026: all seven tests passed, and the local CLI generated an actual SQLite database plus JSON and CSV exports containing 876 records. SQLite integrity and foreign-key checks passed; the JSON round trip preserved every record and nullable nutrient. These generated artifacts are in ignored `output/` and can be recreated with the commands above. No mobile food-log integration or cloud import is implied by this check.

```sql
SELECT chain_id, name, energy_kcal, protein_g, sodium_mg
FROM menu_items
WHERE market = 'CA' AND chain_id = 'tim-hortons'
ORDER BY name;
```

## Refreshing official evidence

1. Open the live official Canadian landing page and identify the document it currently links. Check the actual document date and market; do not choose a search-cached or older PDF solely because its URL looks familiar.
2. Retain a private/local capture and its SHA-256. For the official Harvey's, Swiss Chalet and Subway web-reader captures, the JSON format is `{ "lines": [{ "line": 0, "page": null, "text": "..." }] }`, ordered contiguously from zero. PDF lines also carry their one-based page. Captures must cover the whole source before extraction.
3. Supply `harveys-complete-lines.json`, `swisschalet-complete-lines.json`, `subway-complete-lines.json`, and the currently verified `timhortons-ca-current.pdf` in a local `captures/` directory. Tim Hortons extraction requires `pdfplumber`. Run:

```powershell
python build_catalog.py --captures captures --output menu-items.json --observed-on 2026-10-09
```

Use the actual new verification date on refresh. Update the source manifest, IDs/editions where appropriate, URLs, hashes and counts as part of the same reviewed change. The initial builder deliberately encodes this snapshot's confirmed table structure; it fails on missing panels/changed columns and needs review for a changed source layout. It is not a silent scheduled crawler.

4. Inspect source-backed sample rows across each document, run tests, and import/export the revised snapshot. Preserve unknowns and any changed serving definitions. New live sources must be added explicitly; do not fabricate coverage when a source is inaccessible.

Future app integration should expose source/serving/date, search by Canadian chain, let users confirm the specific item and amount, and create an actual food record only after their confirmation. This snapshot alone does not activate those product flows.
