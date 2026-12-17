# Form food lookup release

The server-only lookup release normalizes every existing **5,993 CNF 2026 composition entry** and **876 Canadian menu entry** into the shared `NutritionFacts` contract. Each entry contains all 13 Canadian core nutrient amount fields, with unavailable values explicitly `null`. This does not fabricate a complete micronutrient analysis: the local CNF SQLite source retains its 173 nutrient definitions and 565,409 observations. The compact release is 1,966,910 bytes and includes 21,206 food-specific edible serving conversions. The mobile application receives only bounded search results and selected-food details.

## Reproduce

After the existing CNF import and chain-menu source preparation, run from this directory:

```powershell
python export_lookup.py
```

The exporter opens CNF SQLite read-only, verifies the pinned release, record counts and integrity, then writes `backend/supabase/functions/food-lookup/catalog.generated.json` and its adjacent report. Repeating the export of unchanged inputs produces the same SHA-256. Menu sources remain distinct from CNF ingredients and do not count toward the 10,000 distinct-dish target. Food source dates and source attribution are retained; a new application release does not make old observations newly measured.

## Search and portions

The authenticated `food-lookup` function accepts `search`, `detail` or `barcode` requests. English/French catalog searches are accent-insensitive, require 3–80 characters and at most eight words, and return at most 20 results with the actual match count. A selected CNF result uses 100 g edible portion and exposes verified per-food serving weights. Volume descriptions are not gram equivalents: for CNF food 1700, its verified 250 ml portion is 257.819 g. Refuse/yield rows and unresolved measure 1116 are excluded from selectable portions.

Canadian menus retain the exact published size and configuration. Of 876 entries, 528 have a positive known metric serving. The remaining 348—including 346 Tim Hortons entries and two Subway seasoning amounts rounded to 0 g—use a named serving with amount 1. Their nutrition can be scaled by serving count, but cannot be converted to grams or millilitres without new evidence. Missing minerals reported only as %DV are not invented as milligrams. Published allergens remain source text; missing information does not establish allergen absence.

The normalized table follows the [Canadian core nutrition fields](https://inspection.canada.ca/en/food-labels/labelling/industry/nutrition-labelling/nutrition-facts-table). It is a personal tracking display, not certification that every source is a compliant retail Nutrition Facts label. Source decimal values are retained for calculation; rounded retail-label claims must not replace them. CNF uses [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada) attribution. Official menu values remain a dated factual snapshot with their original links; no restaurant photography is redistributed.

## Barcode matching and limits

EAN-8, UPC-A, EAN-13 and GTIN-14 codes are length/check-digit validated. Leading-zero equivalents are normalized. UPC-E compression, QR codes and store-specific variable-weight interpretation are not guessed; camera callers should request the supported symbologies. A returned product must match the same normalized code, never a similarly named item.

The function reads [Open Food Facts](https://openfoodfacts.github.io/openfoodfacts-server/api/) using the documented v3.4 compatibility schema. Newer v3.5+ releases changed nutrition structures; an upgrade requires fixture and live staging verification. OFF's [normalized nutrient fields](https://openfoodfacts.github.io/documentation/docs/Product-Opener/schemas/schemas/product_nutrition/) use grams for mass nutrients, including sodium/minerals, which are explicitly converted to the Canadian mg fields. A nutrient's original `_unit` field is not reapplied to the already normalized value. The `_100g` suffix can represent 100 ml for a liquid; an explicit unit is required. A conflicting or unknown basis falls back only to actual published per-serving values, otherwise it remains unavailable. Prepared-product values are not substituted for as-sold values.

Community results identify their source, [ODbL licence](https://opendatacommons.org/licenses/odbl/1-0/) and update date. A community Canada-market tag is evidence of a listing, not verified Canadian packaging or formulation; users confirm against the package. Unavailable or mismatched records lead to manual label entry. Images are not fetched. Only the public barcode goes to OFF; account identifiers, tokens, food diaries, profile measurements and images do not. OFF responses are not merged into the CNF or restaurant release.

The service validates a real nonanonymous Supabase account before querying. `reserve_food_lookup_request` limits a user to 30 lookups per minute and the project to 10 barcode requests per minute, below OFF's documented 15 product requests per minute per IP. The service-only quota record contains account ID, request class and time, never search terms or barcodes; expired metadata is pruned. Requests and responses have byte/deadline limits, errors do not expose provider bodies, and lookup itself does not create a food log or plan.

## Verification

The feature test suite validates all 6,869 records against the shared contract, checks preserved amounts/nulls/zeros and exact serving conversions, bilingual bounded search, unknown menu weights, GTIN identity, unit conversion, conflicting basis rejection, bounded streams, session checks and quota-before-provider ordering. A public OFF staging GET on October 12, 2026 returned HTTP 200 with the expected v3.4 normalized-nutriments structure and explicit ml serving basis. This does not establish Canadian commercial-product coverage or camera performance; real-package scanning needs device acceptance testing.

Deployment requires the quota migration plus the `food-lookup` function. Keep the full catalog in the server bundle; never import `catalog.generated.json` from mobile source. The function performs its own live `auth.getUser` check even when gateway JWT verification is disabled for the existing project setup.
