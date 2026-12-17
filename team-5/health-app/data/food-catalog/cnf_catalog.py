"""Health Canada CNF 2026 importer and read-only nutrition query CLI (stdlib only).

Source nutrient decimal strings are immutable; portions and %DV are derived output.
No dish/recipe is invented and no personal data is read or written.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import sqlite3
import urllib.request
import zipfile
from contextlib import closing
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATASET_URL = "https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109"
DOWNLOAD_URL = "https://open.canada.ca/data/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109/resource/019f2a90-e3a9-489d-b6e1-f74f4ba1d006/download/cnf_fcen_all-files-data_2026.zip"
EXPECTED_SHA256 = "f5faad8977ee6bbdd9d69c8649077cacd87d8658ad200509a4047db1e29edcdd"
ATTRIBUTION = "Canadian Nutrient File, Health Canada, 2026. Contains information licensed under the Open Government Licence - Canada."
LICENSE_URL = "https://open.canada.ca/en/open-government-licence-canada"
COMMON_NUTRIENTS = {
    "energy_kcal": 208, "protein_g": 203, "fat_g": 204, "carbohydrate_g": 205,
    "fibre_g": 291, "sugars_g": 269, "sodium_mg": 307, "saturated_fat_g": 606,
    "trans_fat_g": 605, "cholesterol_mg": 601, "potassium_mg": 306,
    "calcium_mg": 301, "iron_mg": 303,
}
UNITS = {"Gram": "g", "Milligram": "mg", "Microgram": "ug", "kilocalorie": "kcal",
         "kilojoule": "kJ", "International Unit": "IU", "Niacin Equivalents": "NE"}


def optional(value):
    return value if value != "" else None


def iso_date(value):
    if date.fromisoformat(value).isoformat() != value:
        raise ValueError(f"Non-canonical date: {value!r}")
    return value


def number(value):
    parsed = Decimal(value)
    if not parsed.is_finite() or parsed < 0:
        raise ValueError(f"Expected finite non-negative amount: {value!r}")
    numeric = float(parsed)
    if not math.isfinite(numeric):
        raise ValueError("Amount exceeds numeric storage range")
    return numeric


# Each tuple is destination column, source header, parser. Headers are verified before loading.
TABLES = [
    ("Food_Source.csv", "cnf_food_sources", [("code", "Food_Source_Code", int), ("name_en", "Food_Source_Description_EN", str), ("name_fr", "Food_Source_Description_FR", str)]),
    ("CNF_Food_Group.csv", "cnf_food_groups", [("code", "CNF_Food_Group_Code", int), ("name_en", "CNF_Food_Group_Description_EN", str), ("name_fr", "CNF_Food_Group_Description_FR", str)]),
    ("Nutrient_Source.csv", "cnf_nutrient_sources", [("code", "Nutrient_Source_Code", int), ("name_en", "Nutrient_Source_Description_EN", str), ("name_fr", "Nutrient_Source_Description_FR", str)]),
    ("Measure_Type.csv", "cnf_measure_types", [("code", "Measure_Type_Code", int), ("name_en", "Measure_Type_Description_EN", str), ("name_fr", "Measure_Type_Description_FR", str)]),
    ("Measure_Name.csv", "cnf_measures", [("code", "Measure_Code", int), ("name_en", "Measure_Description_and_Unit_EN", str), ("name_fr", "Measure_Description_and_Unit_FR", str)]),
    ("Food_Name.csv", "cnf_foods", [
        ("food_code", "Food_Code", int), ("name_en", "Food_Description_EN", str), ("name_fr", "Food_Description_FR", str),
        ("alternate_en", "Alternate_Description_EN", optional), ("alternate_fr", "Alternate_Description_FR", optional),
        ("food_source_code", "Food_Source_Code", int), ("usda_ndb_code", "USDA_NDB_Code", optional),
        ("food_group_code", "CNF_Food_Group_Code", int), ("comment_en", "Comment_EN", optional),
        ("comment_fr", "Comment_FR", optional), ("scientific_name", "ScientificName", optional),
        ("last_updated_on", "Food_Last_Updated_Date", iso_date)]),
    ("Nutrient_Name.csv", "cnf_nutrients", [
        ("nutrient_code", "Nutrient_Code", int), ("symbol", "Nutrient_Symbol", str), ("source_unit", "Nutrient_Unit", str),
        ("name_en", "Nutrient_Name_EN", str), ("name_fr", "Nutrient_Name_FR", str),
        ("tagname", "Tagname", optional), ("display_decimals", "Nutrient_Decimals", int)]),
    ("Nutrient_Amount.csv", "cnf_amounts", [
        ("food_code", "Food_Code", int), ("nutrient_code", "Nutrient_Code", int),
        ("amount_text", "Nutrient_Amount", str), ("amount", "Nutrient_Amount", number),
        ("standard_error_text", "STD_Error", optional), ("observations_text", "Observations", optional),
        ("nutrient_source_code", "Nutrient_Source_Code", int), ("last_updated_on", "Nutrient_Last_Updated_Date", iso_date)]),
    ("Measure_Weight_Conversion.csv", "cnf_measure_weights", [
        ("food_code", "Food_Code", int), ("measure_type_code", "Measure_Type_Code", int),
        ("measure_code", "Measure_Code", int), ("source_value_text", "Measure_Weight_Conversion", str),
        ("source_value", "Measure_Weight_Conversion", number),
        ("last_updated_on", "Measure_Weight_Conversion_Last_Updated_Date", iso_date)]),
]
EXPECTED_COUNTS = {"Food_Name.csv": 5993, "Nutrient_Name.csv": 173, "Nutrient_Amount.csv": 565409,
                   "Measure_Weight_Conversion.csv": 29868, "Food_Source.csv": 16, "CNF_Food_Group.csv": 23,
                   "Nutrient_Source.csv": 21, "Measure_Type.csv": 3, "Measure_Name.csv": 1494}


def connect(path, readonly=False):
    db = sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True) if readonly else sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def daily_reference():
    return json.loads((ROOT / "canadian-daily-values.json").read_text(encoding="utf-8"))


def resolve_release(db, release_id=None):
    row = db.execute("SELECT release_id FROM source_releases WHERE release_id=?", (release_id,)).fetchone() if release_id else db.execute("SELECT release_id FROM source_releases ORDER BY retrieved_at DESC LIMIT 1").fetchone()
    if row is None:
        raise ValueError("Unknown release" if release_id else "No imported CNF release")
    return row[0]


def import_archive(archive_path, database_path, expected_sha256=EXPECTED_SHA256, enforce_counts=True):
    """Atomic, append-only source release import. Repeated identical import is a verified no-op."""
    archive_path, database_path = Path(archive_path), Path(database_path)
    with archive_path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if digest != expected_sha256:
        raise ValueError(f"Source SHA256 changed: expected {expected_sha256}, got {digest}; review source before importing")
    release_id = "cnf-2026-" + digest[:12]
    database_path.parent.mkdir(parents=True, exist_ok=True)
    db = connect(database_path)
    try:
        db.executescript((ROOT / "schema.sql").read_text(encoding="utf-8"))
        if db.execute("SELECT 1 FROM source_releases WHERE release_id=?", (release_id,)).fetchone():
            report = audit(db, release_id)
            report["import_status"] = "unchanged"
            return report
        with zipfile.ZipFile(archive_path) as archive, db:
            expected_names = {item[0] for item in TABLES}
            if not expected_names.issubset(archive.namelist()):
                raise ValueError("Missing CNF relational CSV file(s)")
            db.execute("INSERT INTO source_releases VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", (
                release_id, "Canadian Nutrient File", "2026", "Health Canada", "CA", "2026-05-14",
                datetime.now(timezone.utc).isoformat(), DATASET_URL, DOWNLOAD_URL, LICENSE_URL, ATTRIBUTION, digest))
            for filename, table, fields in TABLES:
                file_hash = hashlib.sha256(archive.read(filename)).hexdigest()
                with archive.open(filename) as stream, io.TextIOWrapper(stream, encoding="utf-8-sig", newline="") as text:
                    reader = csv.DictReader(text)
                    if set(reader.fieldnames or []) != {field[1] for field in fields}:
                        raise ValueError(f"Unexpected headers in {filename}: {reader.fieldnames}")
                    columns = ["release_id"] + [field[0] for field in fields]
                    statement = f"INSERT INTO {table} ({','.join(columns)}) VALUES ({','.join('?' for _ in columns)})"
                    count = 0

                    def records():
                        nonlocal count
                        for row in reader:
                            if None in row or any(value is None for value in row.values()):
                                raise ValueError(f"Malformed row in {filename}")
                            count += 1
                            yield (release_id,) + tuple(parser(row[source]) for _, source, parser in fields)

                    db.executemany(statement, records())
                if enforce_counts and count != EXPECTED_COUNTS[filename]:
                    raise ValueError(f"Unexpected row count for pinned source {filename}: {count}")
                db.execute("INSERT INTO source_files VALUES(?,?,?,?)", (release_id, filename, file_hash, count))
            dv = daily_reference()
            for item in dv["values"]:
                db.execute("INSERT INTO canadian_daily_values VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING", (
                    dv["reference_version"], dv["population"], item["key"], item["name"], item["amount"], item["unit"],
                    json.dumps(item["cnf_codes"]), dv["source_url"]))
            report = audit(db, release_id)
            report["import_status"] = "imported"
            return report
    finally:
        db.close()


def audit(db, release_id=None):
    if release_id is None:
        row = db.execute("SELECT release_id FROM source_releases ORDER BY retrieved_at DESC LIMIT 1").fetchone()
        if not row:
            raise ValueError("No imported CNF release")
        release_id = row[0]
    source = db.execute("SELECT * FROM source_releases WHERE release_id=?", (release_id,)).fetchone()
    if source is None:
        raise ValueError("Unknown release")
    counts = {}
    for filename, table, _ in TABLES:
        count = db.execute(f"SELECT count(*) FROM {table} WHERE release_id=?", (release_id,)).fetchone()[0]
        source_file = db.execute("SELECT row_count FROM source_files WHERE release_id=? AND filename=?", (release_id, filename)).fetchone()
        if not source_file or source_file[0] != count:
            raise ValueError(f"Stored row count differs from verified source: {filename}")
        counts[table] = count
    if db.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("Foreign key verification failed")
    if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
        raise ValueError("SQLite integrity check failed")
    unresolved = [dict(row) for row in db.execute("""SELECT w.measure_code,count(*) AS affected_rows
      FROM cnf_measure_weights w LEFT JOIN cnf_measures m ON w.release_id=m.release_id AND w.measure_code=m.code
      WHERE w.release_id=? AND m.code IS NULL GROUP BY w.measure_code""", (release_id,))]
    return {"source": dict(source), "counts": counts, "basis": {"grams": 100, "portion": "edible"},
            "quality_warnings": {"unresolved_measure_codes": unresolved},
            "dish_recipe_count": 0, "restaurant_current_menu_count": 0,
            "note": "CNF contains food composition entries including ingredients and prepared foods; none is counted as a distinct recipe."}


def portion_amount(raw_amount, grams):
    """Return decimal text without rounding a source amount; missing remains None."""
    weight = Decimal(str(grams))
    if not weight.is_finite() or weight <= 0:
        raise ValueError("Choose a finite positive edible weight in grams")
    if raw_amount is None:
        return None
    amount = Decimal(raw_amount)
    if not amount.is_finite() or amount < 0:
        raise ValueError("Invalid nutrient amount")
    return format(amount * weight / Decimal(100), "f")


def percent_daily_value(amounts, grams, reference):
    """Require all components; never use zero for an absent nutrient."""
    codes = reference["cnf_codes"]
    if not codes or any(code not in amounts or amounts[code] is None for code in codes):
        return None
    total = sum(Decimal(portion_amount(amounts[code], grams)) for code in codes)
    return format(total / Decimal(reference["amount"]) * Decimal(100), "f")


def food_details(db, food_code, grams="100", measure_code=None, release_id=None):
    release_id = resolve_release(db, release_id)
    row = db.execute("SELECT * FROM cnf_foods WHERE release_id=? AND food_code=?", (release_id, food_code)).fetchone()
    if row is None:
        raise ValueError("Food not found")
    measure = None
    if measure_code is not None:
        measure_row = db.execute("SELECT * FROM cnf_edible_measures WHERE release_id=? AND food_code=? AND measure_code=?", (release_id, food_code, measure_code)).fetchone()
        if measure_row is None:
            raise ValueError("No verified edible measure for this food; refuse/yield cannot be used as a serving")
        measure = dict(measure_row)
        grams = measure["grams_text"]
    portion_amount("0", grams)
    nutrients = []
    amounts = {}
    for nutrient in db.execute("""SELECT a.*, n.symbol,n.source_unit,n.name_en,n.name_fr,n.display_decimals,
          s.name_en AS nutrient_source_en FROM cnf_amounts a
          JOIN cnf_nutrients n USING(release_id,nutrient_code)
          JOIN cnf_nutrient_sources s ON a.release_id=s.release_id AND a.nutrient_source_code=s.code
          WHERE a.release_id=? AND a.food_code=? ORDER BY a.nutrient_code""", (release_id, food_code)):
        item = dict(nutrient)
        amounts[item["nutrient_code"]] = item["amount_text"]
        item["portion_amount_text"] = portion_amount(item["amount_text"], grams)
        item["unit"] = UNITS[item["source_unit"]]
        nutrients.append(item)
    dv = daily_reference()
    return {"food": dict(row), "kind": "food_composition", "source": dict(db.execute("SELECT * FROM source_releases WHERE release_id=?", (release_id,)).fetchone()),
            "portion": {"edible_grams": str(grams), "measure": measure}, "nutrients": nutrients,
            "daily_value_reference": {"version": dv["reference_version"], "population": dv["population"], "source_url": dv["source_url"], "not_a_retail_label": True},
            "percent_daily_value": {item["key"]: percent_daily_value(amounts, grams, item) for item in dv["values"]}}


def search(db, query, limit=20, release_id=None):
    if not query.strip() or len(query) > 120 or not 1 <= limit <= 100:
        raise ValueError("Search requires 1–120 characters and a limit of 1–100")
    tokens = query.casefold().split()
    matches = []
    release_id = resolve_release(db, release_id)
    # Small authoritative catalog: Unicode casefold preserves bilingual matching without extension requirements.
    for row in db.execute("SELECT release_id,food_code,name_en,name_fr,alternate_en,alternate_fr FROM cnf_foods WHERE release_id=? ORDER BY food_code", (release_id,)):
        searchable = " ".join(str(row[key] or "") for key in ["name_en", "name_fr", "alternate_en", "alternate_fr"]).casefold()
        if all(token in searchable for token in tokens):
            matches.append(dict(row))
            if len(matches) == limit:
                break
    return matches


def export_index(db, output_dir):
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    report = audit(db)
    release_id = report["source"]["release_id"]
    amounts = {}
    for row in db.execute("SELECT food_code,nutrient_code,amount_text FROM cnf_amounts WHERE release_id=? AND nutrient_code IN (" + ",".join("?" for _ in COMMON_NUTRIENTS) + ")", (release_id, *COMMON_NUTRIENTS.values())):
        amounts.setdefault(row["food_code"], {})[row["nutrient_code"]] = row["amount_text"]
    foods = []
    for row in db.execute("SELECT food_code,name_en,name_fr,food_group_code,last_updated_on FROM cnf_foods WHERE release_id=? ORDER BY food_code", (release_id,)):
        item = dict(row)
        item["id"] = "cnf:2026:" + str(row["food_code"])
        item["kind"] = "food_composition"
        item["nutrients_per_100g"] = {key: float(amounts[row["food_code"]][code]) if code in amounts.get(row["food_code"], {}) else None for key, code in COMMON_NUTRIENTS.items()}
        foods.append(item)
    payload = {"schema_version": 1, "source": report["source"], "basis": report["basis"], "foods": foods}
    (output_dir / "cnf-food-index.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    (output_dir / "cnf-import-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {"food_count": len(foods), "index": str(output_dir / "cnf-food-index.json")}


def download(destination):
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(DOWNLOAD_URL, headers={"User-Agent": "FormResearch/0.1 public nutrition data import"})
    temporary = destination.with_suffix(".download")
    with urllib.request.urlopen(request, timeout=60) as response, temporary.open("wb") as stream:
        while chunk := response.read(1024 * 1024):
            stream.write(chunk)
    with temporary.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if digest != EXPECTED_SHA256:
        raise ValueError(f"Downloaded archive differs from pinned source: {digest}; kept at {temporary} for review")
    temporary.replace(destination)
    return {"path": str(destination), "sha256": digest}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=ROOT / "generated/catalog.sqlite")
    sub = parser.add_subparsers(dest="command", required=True)
    dl = sub.add_parser("download")
    dl.add_argument("--archive", type=Path, default=ROOT / "raw/cnf-2026.zip")
    imp = sub.add_parser("import")
    imp.add_argument("--archive", type=Path, default=ROOT / "raw/cnf-2026.zip")
    sub.add_parser("audit")
    find = sub.add_parser("search")
    find.add_argument("query")
    find.add_argument("--limit", type=int, default=20)
    show = sub.add_parser("show")
    show.add_argument("food_code", type=int)
    portion = show.add_mutually_exclusive_group()
    portion.add_argument("--grams", default="100")
    portion.add_argument("--measure-code", type=int)
    export = sub.add_parser("export-index")
    export.add_argument("--output-dir", type=Path, default=ROOT / "generated")
    args = parser.parse_args()
    try:
        if args.command == "download":
            result = download(args.archive)
        elif args.command == "import":
            result = import_archive(args.archive, args.db)
        else:
            with closing(connect(args.db, readonly=True)) as db:
                if args.command == "audit": result = audit(db)
                elif args.command == "search": result = search(db, args.query, args.limit)
                elif args.command == "show": result = food_details(db, args.food_code, args.grams, args.measure_code)
                else: result = export_index(db, args.output_dir)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (ValueError, InvalidOperation, sqlite3.Error, OSError, zipfile.BadZipFile) as error:
        parser.exit(1, f"Food catalog: {error}\n")


if __name__ == "__main__":
    main()
