# Forme meal library

This is a small, bundled library of **100 original quantified home recipes**, separate from the 19 dish-inspiration concepts and the 16,036 dish-identity candidates. Every recipe has an immutable `forme-meals-v1` ID, a two-serving batch, measured ingredients, three preparation steps, suggested meal slots and ingredient-derived Calories/protein/carbohydrate/fat values.

`recipe-identities.json` fixes the IDs and display names shared with image mappings. `recipe-specs.json` is the authored source: its ingredient quantities are grams per serving, and every ingredient explicitly selects a CNF food code and preparation state. `build_catalog.py` doubles those quantities into two-serving batches and copies exact numeric source values into `catalog.json`. It performs no name matching, raw/cooked yield conversion, density conversion or nutrient imputation. Run with Python 3.11+ from the repository root:

```sh
python health-app/data/meals/build_catalog.py
```

The source is the existing pinned Canadian Nutrient File 2026 snapshot in `backend/supabase/functions/food-lookup/catalog.generated.json`. The generated catalog preserves its archive metadata, Open Government Licence attribution and a SHA-256 digest of the packed source. Its 98 ingredient snapshots use 100 g edible portions and the exact 13 nutrient fields. Missing micronutrients remain `null`. The mobile and Coach helper imports only this approximately 349 KB subset, not the full food lookup database.

`shared/meal-catalog.ts` exposes `mealCatalog`, `mealTemplateRecipe`, `getMealTemplate`, `mealTemplateFacts` and `mealDisplayNotes`. Recipe identity travels through the existing recipe `notes` field as `Forme library: forme-meals-v1/<id>.` The marker alone does not authorize nutrition: ingredient names, food IDs, amounts, units, states, order, steps, batch servings and notes must match the released recipe exactly. The selected portion, slot and manual/AI authorship may vary. Nutrition describes the selected planned portion as one named serving, which allows the same facts to be frozen when explicitly marked eaten. Future recipe changes need a new version; do not silently change existing release content after publication.

The library includes practical home adaptations, clearly identified in their notes: for example, mung-bean glass noodles for the japchae-inspired recipe, an unfermented rice/chickpea dosa, and baked patties made from cooked chickpeas. Prep times begin with any explicitly cooked ingredients already ready. Raw meat and egg directions use [Health Canada cooking temperatures](https://www.canada.ca/en/health-canada/services/general-food-safety-tips/safe-internal-cooking-temperatures.html); preparation time is approximate. Cooking losses and brand differences are not estimated. Hummus and pesto use the specified CNF composite-food references and keep those limits visible.

Diet and allergen fields describe known ingredient presence; they never certify absence, manufacturing cross-contact, suitability for a particular person or completeness of a commercial product label. Plant-based tags are withheld for uncertain composite ingredients. Source-based estimates are not laboratory-tested recipe labels, clinical dietary advice or professional recipe certification. Images are illustrations of dishes and do not establish ingredient amounts or nutrition. Parent image manifests retain their separate generation provenance.

Focused mobile tests verify all 100 identities and complete macros, every copied source nutrient against its pinned row, null propagation, portion scaling, mutable-recipe rejection, immediate UI visibility, and idempotent mark-as-eaten logging without ingredient lookup requests. Browser and physical-device acceptance remain separate.
