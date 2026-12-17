"""Export an immutable, compact server-only catalog from the real CNF SQLite source.

No personal records are read. Nutrient nulls and original serving bases are preserved.
The packed representation avoids repeating source metadata in thousands of rows.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
from pathlib import Path

CNF_FIELDS = {"kcal": 208, "fatG": 204, "saturatedFatG": 606, "transFatG": 605,
              "carbsG": 205, "fibreG": 291, "sugarsG": 269, "proteinG": 203,
              "cholesterolMg": 601, "sodiumMg": 307, "potassiumMg": 306,
              "calciumMg": 301, "ironMg": 303}
CHAIN_FIELDS = ["energy_kcal", "fat_g", "saturated_fat_g", "trans_fat_g",
                "carbohydrates_g", "fibre_g", "total_sugars_g", "protein_g",
                "cholesterol_mg", "sodium_mg", "potassium_mg", "calcium_mg", "iron_mg"]
ARCHIVE_SHA256 = "f5faad8977ee6bbdd9d69c8649077cacd87d8658ad200509a4047db1e29edcdd"


def export_catalog(database: Path, chain_directory: Path, output: Path):
    db = sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    try:
        source = dict(db.execute("SELECT * FROM source_releases WHERE archive_sha256=?", (ARCHIVE_SHA256,)).fetchone())
        release = source["release_id"]
        counts = {table: db.execute(f"SELECT count(*) FROM {table} WHERE release_id=?", (release,)).fetchone()[0]
                  for table in ["cnf_foods", "cnf_nutrients", "cnf_amounts", "cnf_measure_weights"]}
        if counts != {"cnf_foods": 5993, "cnf_nutrients": 173, "cnf_amounts": 565409, "cnf_measure_weights": 29868}:
            raise ValueError("CNF release counts differ from the pinned official source")
        if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise ValueError("CNF source failed SQLite integrity verification")
        nutrient_codes = list(CNF_FIELDS.values())
        amounts = {}
        for row in db.execute("SELECT food_code,nutrient_code,amount_text FROM cnf_amounts WHERE release_id=? AND nutrient_code IN (" + ",".join("?" for _ in nutrient_codes) + ")", (release, *nutrient_codes)):
            amounts.setdefault(row["food_code"], {})[row["nutrient_code"]] = float(row["amount_text"])
        measures, serving_rows = {}, {}
        for row in db.execute("SELECT * FROM cnf_edible_measures WHERE release_id=? ORDER BY food_code,measure_code", (release,)):
            code = str(row["measure_code"])
            measures[code] = [row["name_en"], row["name_fr"]]
            serving_rows.setdefault(row["food_code"], []).append([row["measure_code"], float(row["grams_text"])])
        foods = []
        for row in db.execute("SELECT * FROM cnf_foods WHERE release_id=? ORDER BY food_code", (release,)):
            food_code = row["food_code"]
            foods.append([food_code, row["name_en"], row["name_fr"], row["alternate_en"], row["alternate_fr"],
                          row["last_updated_on"], [amounts.get(food_code, {}).get(code) for code in nutrient_codes],
                          serving_rows.get(food_code, [])])
    finally:
        db.close()
    menu = json.loads((chain_directory / "menu-items.json").read_text(encoding="utf-8"))
    sources = json.loads((chain_directory / "sources.json").read_text(encoding="utf-8"))
    chain_sources = {item["id"]: {key: item.get(key) for key in ["chain_id", "chain_name", "data_url", "checked_on", "published_as_of"]}
                     for item in sources["sources"] if item["status"] == "imported"}
    chains = []
    for item in menu["items"]:
        if item["market"] != "CA" or item["source_id"] not in chain_sources:
            raise ValueError("Menu entry lacks a verified Canadian source")
        serving = item["serving"]
        # A rounded 0 g serving is not a usable gram denominator.
        grams = serving["mass_g"] if serving["mass_g"] and serving["mass_g"] > 0 else None
        millilitres = serving["volume_ml"] if serving["volume_ml"] and serving["volume_ml"] > 0 else None
        chains.append([item["id"], item["name"], item["source_id"], item["category"], serving["source_label"],
                       grams, millilitres, [item["nutrients"].get(key) for key in CHAIN_FIELDS],
                       item["allergens_source_text"], item["source_locator"]])
    if len(chains) != 876 or len({row[0] for row in chains}) != 876:
        raise ValueError("Menu snapshot changed; review counts and sources before exporting")
    result = {"schemaVersion": 1, "nutrientKeys": list(CNF_FIELDS), "source": source,
              "measureLabels": measures, "foods": foods, "chainSources": chain_sources, "chains": chains}
    encoded = (json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(encoded)
    report = {"cnfFoods": len(foods), "cnfNutrientDefinitionsRetainedInSQLite": counts["cnf_nutrients"],
              "cnfNutrientObservationsRetainedInSQLite": counts["cnf_amounts"], "canadianMenuItems": len(chains),
              "menuItemsWithKnownMetricServing": sum(row[5] is not None or row[6] is not None for row in chains),
              "coreNutrientsPerFood": len(CNF_FIELDS), "verifiedEdibleMeasures": sum(len(row[7]) for row in foods),
              "cnfMissingCoreValues": {key: sum(row[6][index] is None for row in foods) for index, key in enumerate(CNF_FIELDS)},
              "menuMissingCoreValues": {key: sum(row[7][index] is None for row in chains) for index, key in enumerate(CNF_FIELDS)},
              "bytes": len(encoded), "sha256": hashlib.sha256(encoded).hexdigest(),
              "cnfArchiveSha256": ARCHIVE_SHA256, "output": output.name}
    output.with_name("catalog-export-report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=root / "generated/catalog.sqlite")
    parser.add_argument("--chains", type=Path, default=root.parent / "chain-menus")
    parser.add_argument("--output", type=Path, default=root.parent.parent / "backend/supabase/functions/food-lookup/catalog.generated.json")
    args = parser.parse_args()
    print(json.dumps(export_catalog(args.db, args.chains, args.output), indent=2))
