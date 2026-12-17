# Form local dish catalog

A searchable SQLite catalog of published dish identities, with source provenance and a separate mobile editorial subset. Python 3.10+ and SQLite FTS5 are the only requirements; there is no package installation or hosted database dependency.

The 2026-10-09 snapshot contains **16,036 deduplicated named entries: 16,017 candidates and 19 editorially reviewed base identities**. This is not a claim that 10,000 dishes have been individually verified. Bulk taxonomy errors, regional synonyms and homonyms still need review. Unmatched recipe bookmarks do not count as dishes. See the development notes from the repository root at `docs/eddie/dish-catalog.md`.

## Run from this directory

```sh
python catalog.py fetch
python catalog.py build
python catalog.py stats
python catalog.py search hummus --reviewed-only
python catalog.py search rice --limit 10
python catalog.py export --curated --output curated-mobile.json
python catalog.py export --output exports/catalog-candidates.json
python -m unittest discover -s . -p test_catalog.py -v
```

`fetch` needs network access. Existing `raw/` snapshots permit a fully offline rebuild. `--db PATH` is a global argument and precedes the command. Searches use Unicode word-prefix matching, not arbitrary substring matching or fuzzy translation. Every response includes review status.

`catalog.sqlite`, `raw/`, and bulk `exports/` stay local and are ignored by Git. The small `curated-mobile.json`, editorial input, scripts, query definitions and `catalog-report.json` are reviewable source artifacts. Copy only the curated export into `mobile/src/data/meal-inspiration.json` after a successful build.

## Source and editorial boundaries

- Wikidata entity data is [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing). The queries include both instances and subclasses of dish (`Q746549`), then exclude obvious non-dishes, generic ingredients, brands and fictional entries. Subclass membership alone does not grant review approval.
- The [OpenRecipes database](https://github.com/fictive-kin/openrecipes) is CC BY 3.0, attributed to Fictive Kin LLC. The code license is separate. Only titles, short ingredient lists and source URLs enter the catalog; recipe instructions, descriptions and images are never imported. The official example snapshot is old and is retained as bookmarks, not a new count of distinct dishes.
- Form authors the 19 plant adaptation concepts in `editorial-variants.json`. Source URLs establish the underlying dish identity, not the adaptation's recipe, dietary suitability or nutrition. Review covers identity and illustration concepts only. Ingredients, allergens and preparation must still be confirmed.

All 19 exported items carry `sourceId`, `sourceRecordId`, `sourceUrl`, `sourceLicense`, `reviewStatus`, and review scope. Mobile cuisine keys are `chinese`, `japanese`, `korean`, `mediterranean`, `south asian`, and `western`; illustration kinds are `bowl`, `soup`, `roast`, and `noodles`. Ingredient tags describe an authored concept and cannot establish food safety.

## Integrity and reproducibility

The builder deduplicates source IDs, canonical source URLs and normalized names (Unicode, case, accents and punctuation), preserving original aliases and provenance. It does not generate extra dishes from ingredient combinations, nutrient records or recipe variants. Repeated inputs yield the same logical database.

Source files are parsed before replacing the live database. A build uses a separate SQLite file, checks integrity and foreign keys, closes it, then replaces the target. Close external SQLite readers on Windows before rebuilding. Downloads are validated before replacing a good source snapshot; a truncated HTTP 200 response is not accepted.

`catalog-report.json` records source hashes, row counts, retrieval times, exclusions and quality status. Live sources can change; refetching is reproducible as a process, not guaranteed to recreate a historical snapshot byte for byte. The current curated raw query predates the 19th fried-rice concept; that verified base identity comes from the instance snapshot, and the saved VALUES query now includes it for future fetches.

Nine fixture tests cover deduplication, review boundaries, export field allowlisting and identity, SQLite integrity, idempotent rebuilds, and preserving a good database after invalid input. Tests use temporary folders inside this directory for Windows sandbox compatibility.
