import hashlib
import json
import tempfile
import unittest
import zipfile
from contextlib import closing
from pathlib import Path

import cnf_catalog as catalog


class CalculationTests(unittest.TestCase):
    def test_edible_grams_scale_without_modifying_source_or_missing_values(self):
        self.assertEqual(catalog.portion_amount("120", "167"), "200.4")
        self.assertEqual(catalog.portion_amount("0", "167"), "0")
        self.assertIsNone(catalog.portion_amount(None, "167"))
        for weight in ["0", "-1", "NaN", "Infinity"]:
            with self.assertRaises(ValueError):
                catalog.portion_amount("120", weight)

    def test_canadian_reference_is_population_specific_and_combined_fats_require_both(self):
        dv = catalog.daily_reference()
        self.assertEqual(dv["reference_version"], "2022-10-20")
        self.assertEqual(dv["population"], "adults_and_children_4_plus")
        refs = {row["key"]: row for row in dv["values"]}
        self.assertEqual(len(refs), 33)
        self.assertEqual(catalog.percent_daily_value({307: "230"}, "100", refs["sodium"]), "10.0")
        self.assertEqual(catalog.percent_daily_value({606: "2", 605: "0"}, "100", refs["saturated_plus_trans"]), "10.0")
        self.assertIsNone(catalog.percent_daily_value({606: "2"}, "100", refs["saturated_plus_trans"]))
        self.assertIsNone(catalog.percent_daily_value({}, "100", refs["iron"]))
        self.assertIsNone(catalog.percent_daily_value({320: "900"}, "100", refs["vitamin_a"]))
        self.assertNotIn("carbohydrate", refs)
        self.assertNotIn("protein", refs)


@unittest.skipUnless((catalog.ROOT / "raw/cnf-2026.zip").exists(), "Download pinned official source before integration tests")
class SourceIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_root = catalog.ROOT / "generated/test-tmp"
        cls.temp_root.mkdir(parents=True, exist_ok=True)
        cls.temp = tempfile.TemporaryDirectory(prefix="form-cnf-tests-", dir=cls.temp_root)
        cls.db_path = Path(cls.temp.name) / "catalog.sqlite"
        cls.archive = catalog.ROOT / "raw/cnf-2026.zip"
        cls.report = catalog.import_archive(cls.archive, cls.db_path)

    @classmethod
    def tearDownClass(cls):
        assert Path(cls.temp.name).resolve().is_relative_to(cls.temp_root.resolve())
        cls.temp.cleanup()

    def test_full_official_source_counts_basis_and_unresolved_reference_are_honest(self):
        self.assertEqual(self.report["counts"]["cnf_foods"], 5993)
        self.assertEqual(self.report["counts"]["cnf_nutrients"], 173)
        self.assertEqual(self.report["counts"]["cnf_amounts"], 565409)
        self.assertEqual(self.report["counts"]["cnf_measure_weights"], 29868)
        self.assertEqual(self.report["dish_recipe_count"], 0)
        self.assertEqual(self.report["restaurant_current_menu_count"], 0)
        self.assertEqual(self.report["quality_warnings"]["unresolved_measure_codes"], [{"measure_code": 1116, "affected_rows": 1}])
        self.assertEqual(self.report["source"]["archive_sha256"], catalog.EXPECTED_SHA256)

    def test_reimport_is_idempotent_and_keeps_original_retrieval_receipt(self):
        repeated = catalog.import_archive(self.archive, self.db_path)
        self.assertEqual(repeated["import_status"], "unchanged")
        self.assertEqual(repeated["counts"], self.report["counts"])
        self.assertEqual(repeated["source"], self.report["source"])

    def test_source_checksums_prevent_silent_upstream_change(self):
        with self.assertRaisesRegex(ValueError, "Source SHA256 changed"):
            catalog.import_archive(self.archive, self.db_path, expected_sha256="0" * 64)

    def test_2026_measure_is_grams_and_refuse_is_not_a_serving(self):
        with closing(catalog.connect(self.db_path, readonly=True)) as db:
            detail = catalog.food_details(db, 1700, measure_code=415)
            self.assertEqual(detail["portion"]["edible_grams"], "257.819")
            source = {row["nutrient_code"]: row for row in detail["nutrients"]}
            self.assertEqual(source[208]["portion_amount_text"], catalog.portion_amount(source[208]["amount_text"], "257.819"))
            with self.assertRaisesRegex(ValueError, "No verified edible measure"):
                catalog.food_details(db, 1700, measure_code=750)
            unresolved = db.execute("SELECT food_code FROM cnf_measure_weights WHERE measure_code=1116").fetchone()[0]
            with self.assertRaisesRegex(ValueError, "No verified edible measure"):
                catalog.food_details(db, unresolved, measure_code=1116)

    def test_missing_and_zero_distinct_source_dates_and_decimal_precision_retained(self):
        with closing(catalog.connect(self.db_path, readonly=True)) as db:
            row = db.execute("SELECT * FROM cnf_amounts WHERE food_code=2 AND nutrient_code=203").fetchone()
            self.assertEqual(row["amount_text"], "9.544150000")
            self.assertEqual(row["last_updated_on"], "2010-04-16")
            self.assertEqual(db.execute("SELECT amount_text FROM cnf_amounts WHERE food_code=2 AND nutrient_code=221").fetchone()[0], "0")
            food = db.execute("SELECT f.food_code FROM cnf_foods f LEFT JOIN cnf_amounts a ON f.release_id=a.release_id AND f.food_code=a.food_code AND a.nutrient_code=269 WHERE a.food_code IS NULL LIMIT 1").fetchone()[0]
            self.assertIsNone(catalog.food_details(db, food)["percent_daily_value"]["sugars"])
            self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_search_is_bilingual_bounded_and_sql_injection_is_literal(self):
        with closing(catalog.connect(self.db_path, readonly=True)) as db:
            self.assertTrue(catalog.search(db, "applesauce"))
            self.assertTrue(catalog.search(db, "FROMAGE"))
            self.assertEqual(catalog.search(db, "' OR 1=1 --"), [])
            with self.assertRaises(ValueError): catalog.search(db, "")
            with self.assertRaises(ValueError): catalog.search(db, "apple", 101)
            self.assertLessEqual(len(catalog.search(db, "raw", 3)), 3)

    def test_export_covers_exact_source_foods_without_miscounting_as_recipes(self):
        with closing(catalog.connect(self.db_path, readonly=True)) as db:
            result = catalog.export_index(db, Path(self.temp.name) / "export")
        index = json.loads(Path(result["index"]).read_text(encoding="utf-8"))
        self.assertEqual(len(index["foods"]), 5993)
        self.assertEqual(len({item["id"] for item in index["foods"]}), 5993)
        self.assertTrue(all(item["kind"] == "food_composition" for item in index["foods"]))
        self.assertTrue(any(item["nutrients_per_100g"]["sugars_g"] is None for item in index["foods"]))
        self.assertTrue(any(item["nutrients_per_100g"]["sugars_g"] == 0 for item in index["foods"]))

    def test_invalid_new_snapshot_rolls_back_without_damaging_existing_release(self):
        broken = Path(self.temp.name) / "invalid-date.zip"
        with zipfile.ZipFile(self.archive) as source, zipfile.ZipFile(broken, "w", zipfile.ZIP_DEFLATED) as target:
            for filename, _, _ in catalog.TABLES:
                content = source.read(filename)
                if filename == "Food_Name.csv":
                    content = content.replace(b"2012-06-28", b"2012-99-99", 1)
                target.writestr(filename, content)
        with broken.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        with self.assertRaises(ValueError):
            catalog.import_archive(broken, self.db_path, expected_sha256=digest)
        with closing(catalog.connect(self.db_path, readonly=True)) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM source_releases").fetchone()[0], 1)
            self.assertEqual(catalog.audit(db)["counts"], self.report["counts"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
