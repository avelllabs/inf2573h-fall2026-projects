# Development data

The food data has four independent modules. Their record counts are not interchangeable.

| Module | What a record means | Counts and source evidence |
| --- | --- | --- |
| [Dish identities](dishes/) | A source-backed dish or recipe identity, with provenance, deduplication and review status. Editorial variations are separate from the base identity. | Run `python catalog.py stats` in `dishes/`; raw candidates and reviewed concepts remain separate. Only distinct dish identities can contribute to the 10,000-dish target. |
| [Canadian food composition](food-catalog/README.md) | A Health Canada CNF 2026 food-composition entry, including ingredients and some prepared foods, with nutrient observations per 100 g edible portion. | [Import report](food-catalog/generated/cnf-import-report.json): 5,993 foods, 173 nutrient definitions and 565,409 observations. These are not 5,993 distinct recipes. |
| [Canadian chain menus](chain-menus/) | A named Canadian-market menu product in its published serving/configuration, tied to an official source and verification date. | See the module's source manifest, import output and [menu records](chain-menus/menu-items.json). Sizes, add-ons and brands do not increase the distinct-dish count. |
| [Forme meal library](meals/README.md) | An original quantified home recipe with a stable release ID, measured batch, preparation steps and explicitly selected CNF ingredient references. | 100 recipes in `forme-meals-v1`, using 98 exact ingredient snapshots. Recipe portions and nutrient estimates do not add dish-identity or food-source records. |

The dish and source-food catalogs use **local SQLite databases** and reproducible source imports. The mobile app retains [19 reviewed inspiration concepts](../mobile/src/data/meal-inspiration.json), exported from the dish module. Their review covers base identity and editorial wording; it does not establish a quantified recipe, allergy suitability or nutrition. Raw catalog candidates are not automatically shown as recommendations.

The separate meal library bundles 100 authored recipes and their small ingredient-source subset into mobile and Coach source. Its first 19 names retain the inspiration identities, but their new measured recipes have their own `forme-meals-v1` contract. Exact recipes can display calculated nutrition locally without one lookup per ingredient. Changing ingredients, steps, batch servings or notes invalidates that fixed recipe binding; a marker or image alone grants no nutrient facts. See [the library's source and reproduction contract](meals/README.md).

These source datasets are not cloud food-catalog tables. The existing authenticated `food-lookup` Edge Function serves its pinned CNF/chain snapshot and barcode lookup; that deployed lookup is separate from the newly bundled recipe source and any subsequent Coach rollout. Image coverage is also separate: the 100 library identities use 19 retained dish illustrations, seven individual Forme meal assets and 74 new mapped cells in five generated atlases. See food imagery and its limits.

Nutrition never follows automatically from a dish label, cuisine, illustration or similarly named CNF entry. A nutrition calculation needs an explicitly matched food, edible quantity and preparation basis, or the exact chain serving. Preserve missing values as missing, actual zeros as zero, and source publication/observation dates separately from retrieval dates. Canadian Daily Value references in the CNF module explicitly use adults and children aged 4+; they are not individualized targets. See the food data contract for units, provenance and integration boundaries.

Document every external source, licence, vintage and measurement basis. Mark synthetic fixtures as synthetic. Downloaded archives and local database files follow each module's ignore rules; review permissions before redistributing third-party material.

Do not commit real user measurements, health records, private progress photos, credentials or private raw exports. Local `private/`, `uploads/` and `exports/` folders are ignored by Git; ignore rules do not replace reviewing the staged diff.

## Exercise catalog

[exercises/README.md](exercises/README.md) adds an independent movement catalog: 60 exercises, 24 equipment types, 19 muscles and eight condition-specific MET references. It has a reproducible local SQLite database plus a shared JSON release used by both mobile and the coach. Unlike the food datasets above, this exercise release is also deployed in read-only versioned Supabase tables. Manual and AI plans store a checked ID/release and optional prescription, never a fabricated activity log.
