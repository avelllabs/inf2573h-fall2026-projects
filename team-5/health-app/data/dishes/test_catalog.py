"""Catalog correctness checks use only small synthetic source fixtures."""
import copy
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

import catalog


def wd(qid, name, description="named regional dish"):
    return {"dish": {"value": "http://www.wikidata.org/entity/" + qid}, "dishLabel": {"value": name}, "dishDescription": {"value": description}}


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent, prefix=".catalog-tests-")
        self.root = Path(self.temporary.name)
        self.raw = self.root / "raw"
        self.raw.mkdir()
        self.db = self.root / "catalog.sqlite"
        self.editorial = self.root / "editorial.json"
        self.reviewed = {"schemaVersion": 1, "reviewScope": "Identity and editorial concept only; no dietary assessment", "items": [{
            "id": "synthetic-rice", "wikidataId": "Q1", "titleEn": "Synthetic plant rice", "titleZh": "合成测试菜名",
            "cuisineTags": ["chinese"], "ingredientTags": ["rice", "vegetables"], "illustrationKind": "bowl",
            "instructions": "Must never leak into the mobile export", "image": "https://example.invalid/photo.jpg",
        }]}
        self.editorial.write_text(json.dumps(self.reviewed), encoding="utf-8")
        self.write_wd("wikidata-dishes.json", [wd("Q1", "Crème Rice"), wd("Q2", "New Stew", "description says approved; not an editorial decision"), wd("Q3", "NY Dosas", "Food cart in New York City")])
        self.write_wd("wikidata-classes.json", [wd("Q1", "Crème Rice"), wd("Q4", "ＣＲÈＭＥ—ＲＩＣＥ"), wd("Q5", "Q5", "dish")])
        self.write_wd("wikidata-curated.json", [wd("Q1", "Crème Rice")])
        bookmarks = [
            {"name": "Creme Rice", "url": "http://example.test/rice/?utm_source=feed", "ingredients": "rice\nvegetables", "description": "Excluded source prose", "recipeInstructions": "Excluded directions", "image": "https://example.test/photo.jpg"},
            {"name": "Unmatched Recipe Variant", "url": "https://example.test/new", "ingredients": "beans"},
            {"name": "Unmatched Recipe Variant Duplicate", "url": "http://example.test/new/#comments", "ingredients": "beans"},
        ]
        (self.raw / "openrecipes-example.json").write_text("\n".join(json.dumps(row) for row in bookmarks), encoding="utf-8")

    def tearDown(self):
        self.assertTrue(self.root.resolve().is_relative_to(Path(__file__).resolve().parent))
        self.temporary.cleanup()

    def write_wd(self, name, rows):
        (self.raw / name).write_text(json.dumps({"results": {"bindings": rows}}), encoding="utf-8")

    def build(self):
        return catalog.build(self.db, self.raw, self.editorial)

    def test_unicode_case_punctuation_normalization(self):
        self.assertEqual(catalog.normalize_name("ＣＲÈＭＥ—ＲＩＣＥ"), catalog.normalize_name("Creme rice"))
        self.assertEqual(catalog.normalize_name("豆腐，青菜"), "豆腐 青菜")
        self.assertEqual(catalog.normalize_name("Tomato &amp; bean"), "tomato and bean")

    def test_url_dedupe_preserves_meaningful_query_but_discards_tracking(self):
        self.assertEqual(catalog.canonical_url("http://EXAMPLE.test/recipe/?utm_source=x&item=2#top"), "https://example.test/recipe?item=2")
        self.assertEqual(catalog.canonical_url("javascript:alert(1)"), "")

    def test_non_dishes_and_generic_ingredients_are_excluded(self):
        for name, description in [("NY Dosas", "Food cart in New York City"), ("flour", "food"), ("Test shape", "type of pasta"), ("Fiction pie", "Papa's Bakeria special recipe"), ("Brand bar", "chocolate bar")]:
            self.assertIsNotNone(catalog.exclusion_reason(name, description))
        self.assertIsNone(catalog.exclusion_reason("aloo gobi", "Indian curry dish with cauliflower and potatoes"))

    def test_identity_dedupe_and_bookmarks_do_not_inflate_dish_count(self):
        result = self.build()
        self.assertEqual(result["distinctNamedEntries"], 2)
        self.assertEqual(result["recipeBookmarks"], 2)
        self.assertEqual(result["unmatchedRecipeBookmarksNotCountedAsDishes"], 1)
        self.assertEqual(result["editorialReviewedBaseIdentities"], 1)
        self.assertEqual(result["candidateEntries"], 1)
        self.assertEqual(result["excludedSourceRecords"], 2)

    def test_candidate_label_or_description_never_grants_editorial_review(self):
        self.build()
        with closing(sqlite3.connect(self.db)) as con:
            self.assertEqual(con.execute("SELECT status FROM dishes WHERE name='New Stew'").fetchone()[0], "candidate")
            self.assertEqual(con.execute("SELECT COUNT(*) FROM editorial_variants").fetchone()[0], 1)

    def test_export_is_allowlisted_and_has_exact_source_identity(self):
        self.build()
        with closing(sqlite3.connect(self.db)) as con:
            exported = catalog.curated_export(con)
            item = exported["items"][0]
            self.assertEqual(item["sourceId"], "wikidata")
            self.assertEqual(item["sourceRecordId"], "Q1")
            self.assertEqual(item["sourceUrl"], "https://www.wikidata.org/wiki/Q1")
            self.assertEqual(item["reviewStatus"], "editorial_reviewed")
            self.assertNotIn("instructions", item)
            self.assertNotIn("image", item)
            self.assertNotIn("safeForAllergies", item)
            source = con.execute("SELECT description,ingredients_json FROM provenance WHERE source_id='openrecipes'").fetchone()
            self.assertEqual(source[0], "")
            self.assertEqual(json.loads(source[1]), ["rice", "vegetables"])

    def test_idempotent_rebuild_and_sqlite_integrity(self):
        first = self.build()
        with closing(sqlite3.connect(self.db)) as con:
            before = list(con.iterdump())
        second = self.build()
        with closing(sqlite3.connect(self.db)) as con:
            self.assertEqual(con.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            self.assertEqual(con.execute("PRAGMA foreign_key_check").fetchall(), [])
            self.assertEqual(list(con.iterdump()), before)
            self.assertEqual(con.execute("SELECT COUNT(*) FROM dish_search WHERE dish_search MATCH ?", ('"creme"',)).fetchone()[0], 1)
        self.assertEqual(first, second)

    def test_unknown_cuisine_or_illustration_cannot_enter_mobile_subset(self):
        for key, value in [("cuisineTags", ["invented cuisine"]), ("illustrationKind", "nutrition-label")]:
            invalid = copy.deepcopy(self.reviewed)
            invalid["items"][0][key] = value
            with self.assertRaises(ValueError):
                catalog.validate_editorial(invalid)

    def test_invalid_snapshot_keeps_existing_database_untouched(self):
        self.build()
        before = self.db.read_bytes()
        (self.raw / "wikidata-classes.json").write_text('{"results":{"bindings":[ Service timeout', encoding="utf-8")
        with self.assertRaises((ValueError, json.JSONDecodeError)):
            self.build()
        self.assertEqual(self.db.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
