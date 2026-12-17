import copy
import csv
from contextlib import closing
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from build_catalog import merge_exact_duplicates, number, validate
from chain_menu_db import export_catalog, import_catalog

ROOT = Path(__file__).parent


class ChainMenuTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        (ROOT / "output").mkdir(exist_ok=True)
        cls.catalog = json.loads((ROOT / "menu-items.json").read_text(encoding="utf-8"))
        cls.items = cls.catalog["items"]
        cls.sources = json.loads((ROOT / "sources.json").read_text(encoding="utf-8"))["sources"]

    def find(self, chain, name, category=None):
        found = [row for row in self.items if row["chain_id"] == chain and row["name"] == name
                 and (category is None or row["category"] == category)]
        self.assertEqual(len(found), 1)
        return found[0]

    def test_record_count_matches_provenance(self):
        validate(self.items)
        self.assertEqual(len(self.items), 876)
        for source in self.sources:
            self.assertEqual(sum(row["source_id"] == source["id"] for row in self.items), source["record_count"])

    def test_source_backed_examples_and_distinct_units(self):
        angus = self.find("harveys", "Angus Burger")
        self.assertEqual((angus["serving"]["mass_g"], angus["nutrients"]["energy_kcal"], angus["nutrients"]["protein_g"]), (157, 410, 18))
        soup = self.find("swiss-chalet", "Chalet Chicken Soup", "STARTERS")
        self.assertEqual((soup["serving"]["mass_g"], soup["nutrients"]["energy_kcal"], soup["nutrients"]["sodium_mg"]), (353, 170, 1160))
        sandwich = self.find("subway", "Steak'n Bacon", '6" Steak Subs')
        self.assertEqual((sandwich["nutrients"]["energy_kcal"], sandwich["nutrients"]["sodium_mg"]), (600, 1490))
        self.assertIsNone(sandwich["nutrients"]["calcium_mg"])
        self.assertEqual(sandwich["nutrients"]["calcium_dv_percent"], 10)
        coffee = self.find("tim-hortons", "Double Double Coffee - Medium")
        self.assertEqual((coffee["nutrients"]["energy_kcal"], coffee["nutrients"]["fat_g"], coffee["nutrients"]["total_sugars_g"]), (200, 13, 21))
        self.assertIsNone(coffee["serving"]["mass_g"])
        self.assertIsNone(coffee["serving"]["volume_ml"])
        self.assertIsNone(coffee["allergens_source_text"])

    def test_missing_values_are_not_zero(self):
        self.assertIsNone(number(None))
        self.assertIsNone(number("-"))
        self.assertEqual(number("0"), 0)
        self.assertEqual(number("0.1"), 0.1)
        for value in ["<1", "1%", "NaN", "1+", "unknown"]:
            with self.assertRaises(ValueError):
                number(value)
        black = self.find("tim-hortons", "Original Blend Coffee - Small")
        self.assertEqual(black["nutrients"]["fat_g"], 0)
        self.assertIsNone(black["nutrients"]["potassium_mg"])

    def test_identical_duplicate_preserves_both_locations(self):
        donut = self.find("tim-hortons", "Maple Glazed Donut")
        self.assertIn("PDF page 9", donut["source_locator"])
        self.assertIn("PDF page 10", donut["source_locator"])
        first = copy.deepcopy(self.items[0])
        second = copy.deepcopy(first)
        second["source_locator"] = "A second observed source row"
        self.assertEqual(len(merge_exact_duplicates([first, second])), 1)
        second["nutrients"]["energy_kcal"] += 1
        with self.assertRaises(ValueError):
            merge_exact_duplicates([first, second])

    def test_bad_numeric_values_and_foreign_market_rejected(self):
        for value in [float("nan"), float("inf"), -1, True, "100"]:
            bad = copy.deepcopy(self.items[0])
            bad["nutrients"]["energy_kcal"] = value
            with self.assertRaises(ValueError):
                validate([bad])
        bad = copy.deepcopy(self.items[0])
        bad["market"] = "US"
        with self.assertRaises(ValueError):
            validate([bad])

    def test_sqlite_json_csv_round_trip_and_no_implicit_overwrite(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "output", prefix="test-") as directory:
            root = Path(directory)
            database = root / "menu.sqlite"
            self.assertEqual(import_catalog(ROOT / "menu-items.json", ROOT / "sources.json", database), len(self.items))
            with closing(sqlite3.connect(database)) as db:
                self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0], "ok")
                self.assertEqual(db.execute("SELECT COUNT(*) FROM menu_items").fetchone()[0], 876)
                self.assertEqual(db.execute("SELECT COUNT(*) FROM menu_items WHERE chain_id='tim-hortons' AND serving_mass_g IS NULL").fetchone()[0], 346)
            before = database.read_bytes()
            with self.assertRaises(FileExistsError):
                import_catalog(ROOT / "menu-items.json", ROOT / "sources.json", database)
            self.assertEqual(database.read_bytes(), before)
            export_catalog(database, root / "menu.json", "json")
            exported = json.loads((root / "menu.json").read_text(encoding="utf-8"))
            self.assertEqual(sorted(exported["items"], key=lambda x: x["id"]), sorted(self.items, key=lambda x: x["id"]))
            export_catalog(database, root / "menu.csv", "csv")
            with (root / "menu.csv").open(encoding="utf-8", newline="") as handle:
                rows = list(csv.DictReader(handle))
            self.assertEqual(len(rows), 876)
            black = next(row for row in rows if row["chain_id"] == "tim-hortons" and row["name"] == "Original Blend Coffee - Small")
            self.assertEqual(black["fat_g"], "0")
            self.assertEqual(black["serving_mass_g"], "")
            self.assertEqual(black["potassium_mg"], "")

    def test_unverified_source_rejected_before_database_creation(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "output", prefix="test-") as directory:
            root = Path(directory)
            bad = copy.deepcopy(self.catalog)
            bad["items"][0]["source_id"] = "an-unverified-source"
            invalid = root / "invalid.json"
            invalid.write_text(json.dumps(bad), encoding="utf-8")
            with self.assertRaises(ValueError):
                import_catalog(invalid, ROOT / "sources.json", root / "invalid.sqlite")
            self.assertFalse((root / "invalid.sqlite").exists())


if __name__ == "__main__":
    unittest.main()
