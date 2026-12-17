"""Reproducible local dish identity catalog; Python standard library only.

Bulk candidates are never promoted to dietary/allergy-safe recommendations.
Only allowlisted title, ingredient, URL and Wikidata fact fields are imported.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import html
import json
from pathlib import Path
import re
import sqlite3
import unicodedata
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
SOURCE_METADATA = {
    "wikidata": {
        "name": "Wikidata", "homepage": "https://www.wikidata.org/",
        "datasetUrl": "https://query.wikidata.org/sparql", "license": "CC0-1.0",
        "licenseUrl": "https://www.wikidata.org/wiki/Wikidata:Licensing",
        "attribution": "Wikidata contributors; structured entity data under CC0.",
    },
    "openrecipes": {
        "name": "OpenRecipes example bookmark snapshot", "homepage": "https://github.com/fictive-kin/openrecipes",
        "datasetUrl": "https://openrecipes.s3.amazonaws.com/openrecipes.txt", "license": "CC-BY-3.0",
        "licenseUrl": "https://creativecommons.org/licenses/by/3.0/",
        "attribution": "Open Recipes Database, © 2013 Fictive Kin LLC, CC BY 3.0. Titles, ingredient lists and links only; normalized and deduplicated by Form.",
    },
}
GENERIC_NAMES = {
    "dish", "food", "prepared food", "cuisine", "meal", "main course", "side dish", "dessert", "snack",
    "breakfast", "lunch", "dinner", "soup", "salad", "bread", "cake", "pastry", "pasta", "noodle",
    "noodles", "sauce", "condiment", "seasoning", "beverage", "drink", "cocktail", "alcoholic beverage",
    "ingredient", "food ingredient", "confectionery", "candy", "flavour", "flavor", "sweet", "baked goods",
    "rice", "wheat", "flour", "sugar", "salt", "milk", "butter", "egg", "eggs", "meat", "poultry",
    "fish", "fruit", "vegetable", "vegetables", "water", "oil", "spice", "spices", "cheese", "yogurt",
    "palate cleanser", "slice of bread", "bread slice", "chocolate bar", "candy bar", "food cart",
}
NON_DISH = re.compile(
    r"\b(restaurant|food stall|food truck|food cart|café|cafe|company|manufacturer|brand|supermarket|retailer|factory|"
    r"candy bar|chocolate bar|instant noodle|cup noodle|"
    r"fictional|video game|special recipe|computer game|television|film|novel|album|song|painting|sculpture|"
    r"taxon|species|genus|cultivar|chemical compound|food additive|vitamin|nutrient|cooking technique|"
    r"cooking method|kitchen utensil|cookware|wikimedia|disambiguation|family name|given name)\b", re.I)
INGREDIENT = re.compile(r"\b(raw ingredient|food ingredient|culinary ingredient|type of pasta|pasta shape|dough sheets|cut of (?:beef|pork|meat)|variety of (?:rice|wheat|soybean)|flavo[ur]+ of)\b", re.I)
GENERIC_CLASS = re.compile(r"^(?:list of|category of|types of|varieties of)\b|\bcuisine$", re.I)
CUISINE_TAGS = {"chinese", "japanese", "korean", "mediterranean", "south asian", "western"}
ILLUSTRATION_KINDS = {"bowl", "soup", "roast", "noodles"}
EDITORIAL_FIELDS = {"id", "wikidataId", "titleEn", "titleZh", "cuisineTags", "ingredientTags", "illustrationKind", "adaptationNote"}


def normalize_name(value: str) -> str:
    value = html.unescape(re.sub(r"<[^>]+>", " ", str(value)))
    value = unicodedata.normalize("NFKD", value).casefold().replace("&", " and ")
    value = "".join(c for c in value if not unicodedata.combining(c))
    return " ".join("".join(c if c.isalnum() else " " for c in value).split())


def clean_title(value: str) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", str(value))).split())


def canonical_url(value: str) -> str:
    parts = urlsplit(str(value).strip())
    if parts.scheme not in {"http", "https"} or not parts.netloc:
        return ""
    query = [(key, val) for key, val in parse_qsl(parts.query) if not key.lower().startswith("utm_") and key.lower() not in {"fbclid", "gclid"}]
    return urlunsplit(("https", parts.netloc.lower(), parts.path.rstrip("/") or "/", urlencode(sorted(query)), ""))


def exclusion_reason(name: str, description: str = "", types: list[str] | None = None) -> str | None:
    normalized = normalize_name(name)
    if not normalized or re.fullmatch(r"q\d+", normalized):
        return "missing_human_readable_label"
    if len(name) > 180:
        return "title_too_long_for_dish_identity"
    if normalized in GENERIC_NAMES or GENERIC_CLASS.search(name) or re.search(r"\bplant$", name, re.I):
        return "generic_category_or_ingredient"
    evidence = " ".join([description, *(types or [])])
    if NON_DISH.search(evidence):
        return "non_dish_or_fictional_or_brand"
    if INGREDIENT.search(evidence):
        return "ingredient_or_flavor_variant"
    if re.search(r"\b(?:USDA|nutrient|nutrition facts|calories per|without added salt)\b", name, re.I):
        return "nutrition_or_commodity_variant"
    return None


def read_json_records(path: Path) -> list[dict]:
    text = path.read_text(encoding="utf-8-sig")
    try:
        data = json.loads(text)
        if isinstance(data, list):
            return data
        if isinstance(data, dict) and "results" in data:
            return data["results"]["bindings"]
        return [data]
    except json.JSONDecodeError:
        # The official OpenRecipes example is JSONL, not one JSON array.
        records = []
        for line in text.splitlines():
            if line.strip():
                record = json.loads(line)
                if not isinstance(record, dict):
                    raise ValueError("Expected JSON objects")
                records.append(record)
        return records


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def snapshot_info(path: Path, source: str, rows: int) -> dict:
    return {"file": path.name, "source": source, "sha256": sha256(path), "rawRows": rows, "bytes": path.stat().st_size,
            "retrievedAt": datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat()}


def validate_editorial(editorial: dict) -> None:
    seen = set()
    for item in editorial["items"]:
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", item["id"]) or item["id"] in seen:
            raise ValueError("Invalid or duplicate editorial variant ID")
        seen.add(item["id"])
        if not re.fullmatch(r"Q\d+", item["wikidataId"]):
            raise ValueError("Editorial identity must cite a Wikidata entity")
        if item["illustrationKind"] not in ILLUSTRATION_KINDS or not set(item["cuisineTags"]).issubset(CUISINE_TAGS):
            raise ValueError("Unknown editorial illustration or cuisine tag")
        if not item["ingredientTags"] or any(not isinstance(tag, str) or not tag or len(tag) > 80 for tag in item["ingredientTags"]):
            raise ValueError("Editorial ingredients must be short, explicit concept tags")


def field(row: dict, key: str) -> str:
    value = row.get(key, {})
    return value.get("value", "") if isinstance(value, dict) else ""


def wikidata_records(paths: list[Path]) -> tuple[list[dict], list[dict]]:
    entities: dict[str, dict] = {}
    snapshots = []
    for path in paths:
        rows = read_json_records(path)
        snapshots.append(snapshot_info(path, "wikidata", len(rows)))
        for row in rows:
            qid = field(row, "dish").rsplit("/", 1)[-1]
            if not re.fullmatch(r"Q\d+", qid):
                raise ValueError(f"Invalid entity identity in {path.name}")
            entity = entities.setdefault(qid, {"source": "wikidata", "recordId": qid, "sourceUrl": f"https://www.wikidata.org/wiki/{qid}", "name": "", "nameZh": "", "description": "", "countries": set(), "cuisines": set(), "types": set(), "ingredients": [], "snapshotFiles": set()})
            for target, key in [("name", "dishLabel"), ("nameZh", "labelZh"), ("description", "dishDescription")]:
                value = field(row, key)
                if value:
                    entity[target] = value
            for target, key in [("countries", "countryLabel"), ("cuisines", "cuisineLabel"), ("types", "typeLabel"), ("types", "parentLabel")]:
                value = field(row, key)
                if value:
                    entity[target].add(value)
            entity["snapshotFiles"].add(path.name)
    output = []
    for entity in sorted(entities.values(), key=lambda value: int(value["recordId"][1:])):
        for key in ["countries", "cuisines", "types", "snapshotFiles"]:
            entity[key] = sorted(entity[key])
        output.append(entity)
    return output, snapshots


def openrecipes_records(path: Path) -> tuple[list[dict], dict]:
    rows = read_json_records(path)
    output = []
    for row in rows:
        name = clean_title(row.get("name", ""))
        url = canonical_url(row.get("url", ""))
        ingredients = row.get("ingredients", [])
        if isinstance(ingredients, str):
            ingredients = ingredients.splitlines()
        # No instructions, descriptions, images, yields, ratings or nutrition are read.
        ingredients = [clean_title(item) for item in ingredients if isinstance(item, str) and len(item) <= 240][:100]
        output.append({"source": "openrecipes", "recordId": hashlib.sha256((url or normalize_name(name)).encode()).hexdigest()[:24], "sourceUrl": url, "name": name, "nameZh": "", "description": "", "countries": [], "cuisines": [], "types": [], "ingredients": ingredients, "snapshotFiles": [path.name]})
    return output, snapshot_info(path, "openrecipes", len(rows))


SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE metadata(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE sources(id TEXT PRIMARY KEY, metadata_json TEXT NOT NULL);
CREATE TABLE dishes(id TEXT PRIMARY KEY, name TEXT NOT NULL, normalized_name TEXT UNIQUE NOT NULL,
 name_zh TEXT NOT NULL DEFAULT '', status TEXT NOT NULL CHECK(status IN ('candidate','editorial_reviewed')));
CREATE TABLE provenance(dish_id TEXT NOT NULL REFERENCES dishes(id), source_id TEXT NOT NULL REFERENCES sources(id),
 source_record_id TEXT NOT NULL, source_url TEXT NOT NULL, source_name TEXT NOT NULL, description TEXT NOT NULL,
 ingredients_json TEXT NOT NULL, countries_json TEXT NOT NULL, cuisines_json TEXT NOT NULL, types_json TEXT NOT NULL,
 snapshot_files_json TEXT NOT NULL, PRIMARY KEY(source_id,source_record_id));
CREATE INDEX provenance_dish ON provenance(dish_id);
CREATE TABLE aliases(dish_id TEXT NOT NULL REFERENCES dishes(id), name TEXT NOT NULL, normalized_name TEXT NOT NULL,
 PRIMARY KEY(dish_id,name));
CREATE TABLE exclusions(source_id TEXT NOT NULL, source_record_id TEXT NOT NULL, name TEXT NOT NULL, reason TEXT NOT NULL,
 PRIMARY KEY(source_id,source_record_id));
CREATE TABLE editorial_variants(id TEXT PRIMARY KEY, dish_id TEXT NOT NULL REFERENCES dishes(id), data_json TEXT NOT NULL,
 review_scope TEXT NOT NULL, review_status TEXT NOT NULL CHECK(review_status='editorial_reviewed'));
CREATE TABLE recipe_bookmarks(source_record_id TEXT PRIMARY KEY, name TEXT NOT NULL, normalized_name TEXT NOT NULL,
 source_url TEXT NOT NULL, ingredients_json TEXT NOT NULL, matched_dish_id TEXT REFERENCES dishes(id),
 license TEXT NOT NULL, attribution TEXT NOT NULL);
CREATE VIRTUAL TABLE dish_search USING fts5(dish_id UNINDEXED,name,name_zh,aliases,tokenize='unicode61 remove_diacritics 2');
"""


def build(database: Path, raw_dir: Path, editorial_path: Path) -> dict:
    paths = [raw_dir / name for name in ["wikidata-dishes.json", "wikidata-classes.json", "wikidata-curated.json"]]
    missing = [str(path) for path in paths if not path.exists()]
    if missing:
        raise ValueError("Missing required verified snapshots: " + ", ".join(missing))
    records, snapshots = wikidata_records(paths)
    wikidata_count = len(records)
    recipe_path = raw_dir / "openrecipes-example.json"
    if recipe_path.exists():
        recipe_records, snapshot = openrecipes_records(recipe_path)
        records.extend(recipe_records)
        snapshots.append(snapshot)
    editorial = json.loads(editorial_path.read_text(encoding="utf-8"))
    validate_editorial(editorial)
    curated_qids = {row["wikidataId"] for row in editorial["items"]}
    temporary = database.with_suffix(".building.sqlite")
    database.parent.mkdir(parents=True, exist_ok=True)
    if temporary.exists():
        temporary.unlink()
    con = sqlite3.connect(temporary)
    try:
        con.executescript(SCHEMA)
        for source, data in SOURCE_METADATA.items():
            con.execute("INSERT INTO sources VALUES (?,?)", (source, json.dumps(data, ensure_ascii=False)))
        accepted_records = 0
        for record in records:
            name = clean_title(record["name"])
            reason = exclusion_reason(name, record["description"], record["types"])
            # Only the explicitly reviewed identity list can override generic-type heuristics.
            reviewed = record["source"] == "wikidata" and record["recordId"] in curated_qids
            if record["source"] == "openrecipes" and not record["sourceUrl"]:
                reason = "missing_source_url"
            if reason and not reviewed:
                con.execute("INSERT OR IGNORE INTO exclusions VALUES (?,?,?,?)", (record["source"], record["recordId"], name, reason))
                continue
            norm = normalize_name(name)
            same_source = con.execute("SELECT dish_id FROM provenance WHERE source_id=? AND source_record_id=?", (record["source"], record["recordId"])).fetchone()
            same_name = con.execute("SELECT id FROM dishes WHERE normalized_name=?", (norm,)).fetchone()
            if record["source"] == "openrecipes":
                match = (same_source or same_name or (None,))[0]
                con.execute("INSERT OR IGNORE INTO recipe_bookmarks VALUES (?,?,?,?,?,?,?,?)", (record["recordId"], name, norm, record["sourceUrl"], json.dumps(record["ingredients"], ensure_ascii=False), match, SOURCE_METADATA["openrecipes"]["license"], SOURCE_METADATA["openrecipes"]["attribution"]))
                # A recipe title or variant is not another independently established dish identity.
                if match is None:
                    continue
            identity = (same_source or same_name or ("dish_" + hashlib.sha256(norm.encode()).hexdigest()[:20],))[0]
            status = "editorial_reviewed" if reviewed else "candidate"
            con.execute("INSERT OR IGNORE INTO dishes VALUES (?,?,?,?,?)", (identity, name, norm, record["nameZh"], status))
            if reviewed:
                con.execute("UPDATE dishes SET status='editorial_reviewed' WHERE id=?", (identity,))
            if record["nameZh"]:
                con.execute("UPDATE dishes SET name_zh=? WHERE id=? AND name_zh=''", (record["nameZh"], identity))
            con.execute("INSERT OR IGNORE INTO aliases VALUES (?,?,?)", (identity, name, norm))
            values = [identity, record["source"], record["recordId"], record["sourceUrl"], name, record["description"]]
            values.extend(json.dumps(record[key], ensure_ascii=False) for key in ["ingredients", "countries", "cuisines", "types", "snapshotFiles"])
            inserted = con.execute("INSERT OR IGNORE INTO provenance VALUES (?,?,?,?,?,?,?,?,?,?,?)", values).rowcount
            accepted_records += inserted
        for variant in editorial["items"]:
            row = con.execute("SELECT dish_id FROM provenance WHERE source_id='wikidata' AND source_record_id=?", (variant["wikidataId"],)).fetchone()
            if not row:
                raise ValueError(f"Curated base identity absent from source data: {variant['wikidataId']}")
            con.execute("INSERT INTO editorial_variants VALUES (?,?,?,?,?)", (variant["id"], row[0], json.dumps(variant, ensure_ascii=False), editorial["reviewScope"], "editorial_reviewed"))
        for row in con.execute("SELECT id,name,name_zh FROM dishes ORDER BY id").fetchall():
            aliases = " ".join(value[0] for value in con.execute("SELECT name FROM aliases WHERE dish_id=? ORDER BY name", (row[0],)))
            con.execute("INSERT INTO dish_search VALUES (?,?,?,?)", (*row, aliases))
        summary = {
            "schemaVersion": 1, "retrievedOn": max(snapshot["retrievedAt"][:10] for snapshot in snapshots), "wikidataSourceIdentities": wikidata_count,
            "sourceRecordsBeforeDedupe": len(records), "acceptedSourceRecords": accepted_records,
            "distinctNamedEntries": con.execute("SELECT COUNT(*) FROM dishes").fetchone()[0],
            "candidateEntries": con.execute("SELECT COUNT(*) FROM dishes WHERE status='candidate'").fetchone()[0],
            "editorialReviewedBaseIdentities": con.execute("SELECT COUNT(*) FROM dishes WHERE status='editorial_reviewed'").fetchone()[0],
            "editorialVariants": con.execute("SELECT COUNT(*) FROM editorial_variants").fetchone()[0],
            "recipeBookmarks": con.execute("SELECT COUNT(*) FROM recipe_bookmarks").fetchone()[0],
            "unmatchedRecipeBookmarksNotCountedAsDishes": con.execute("SELECT COUNT(*) FROM recipe_bookmarks WHERE matched_dish_id IS NULL").fetchone()[0],
            "excludedSourceRecords": con.execute("SELECT COUNT(*) FROM exclusions").fetchone()[0],
            "exclusionReasons": dict(con.execute("SELECT reason,COUNT(*) FROM exclusions GROUP BY reason ORDER BY reason")),
            "sourceSnapshots": snapshots,
            "qualityStatus": "Bulk entries are source-derived candidates, not 10,000 individually verified dishes. Editorial review covers identity and illustration concepts only, never diet/allergy safety.",
            "unusedDownloads": ["openrecipes.json.gz: official latest endpoint returned an empty 20-byte gzip archive", "wikidata-dishes-expanded.json: combined metadata query timed out mid-stream; invalid JSON, never ingested"],
        }
        summary["mergedSourceRecords"] = accepted_records - summary["distinctNamedEntries"]
        for key, value in summary.items():
            con.execute("INSERT INTO metadata VALUES (?,?)", (key, json.dumps(value, ensure_ascii=False)))
        if con.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or con.execute("PRAGMA foreign_key_check").fetchall():
            raise RuntimeError("Database integrity check failed")
        con.commit()
    finally:
        con.close()
    temporary.replace(database)
    return summary


def curated_export(con: sqlite3.Connection) -> dict:
    rows = con.execute("SELECT v.data_json,v.review_scope,d.id,d.name,p.source_url FROM editorial_variants v JOIN dishes d ON d.id=v.dish_id JOIN provenance p ON p.dish_id=d.id AND p.source_id='wikidata' ORDER BY v.rowid").fetchall()
    items = []
    seen = set()
    for raw, scope, identity, base_name, url in rows:
        variant = json.loads(raw)
        if variant["id"] in seen or not url.endswith("/" + variant["wikidataId"]):
            continue
        seen.add(variant["id"])
        allowed = {key: value for key, value in variant.items() if key in EDITORIAL_FIELDS}
        items.append({**allowed, "baseDishId": identity, "baseName": base_name, "sourceId": "wikidata", "sourceRecordId": variant["wikidataId"], "sourceUrl": url, "sourceLicense": "CC0-1.0", "reviewStatus": "editorial_reviewed", "reviewScope": scope, "note": "Form editorial plant-based suggestion; ingredients to confirm"})
    return {"schemaVersion": 1, "source": {"catalog": "Form local dish identity catalog", "identities": SOURCE_METADATA["wikidata"], "editorial": "Form-authored plant-based inspiration concepts; not source recipes", "scope": "No dietary/allergy or nutritional suitability has been verified."}, "items": items}


def fetch(raw_dir: Path) -> None:
    raw_dir.mkdir(parents=True, exist_ok=True)
    jobs = [("wikidata-dishes.json", ROOT / "wikidata-instances.sparql"), ("wikidata-classes.json", ROOT / "wikidata-classes.sparql"), ("wikidata-curated.json", ROOT / "wikidata-curated.sparql")]
    for name, query_file in jobs:
        url = "https://query.wikidata.org/sparql?" + urlencode({"format": "json", "query": query_file.read_text(encoding="utf-8")})
        pending = raw_dir / (name + ".pending")
        with urlopen(Request(url, headers={"User-Agent": "FormDishCatalog/0.1 educational data import", "Accept": "application/sparql-results+json"}), timeout=100) as response:
            pending.write_bytes(response.read())
        read_json_records(pending)  # Never replace a good snapshot with a truncated HTTP 200.
        pending.replace(raw_dir / name)
        print(f"Validated {name}")
    pending = raw_dir / "openrecipes-example.json.pending"
    with urlopen(Request(SOURCE_METADATA["openrecipes"]["datasetUrl"], headers={"User-Agent": "FormDishCatalog/0.1"}), timeout=60) as response:
        pending.write_bytes(response.read())
    read_json_records(pending)
    pending.replace(raw_dir / "openrecipes-example.json")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=ROOT / "catalog.sqlite")
    commands = parser.add_subparsers(dest="command", required=True)
    fetch_parser = commands.add_parser("fetch")
    fetch_parser.add_argument("--raw-dir", type=Path, default=ROOT / "raw")
    build_parser = commands.add_parser("build")
    build_parser.add_argument("--raw-dir", type=Path, default=ROOT / "raw")
    build_parser.add_argument("--editorial", type=Path, default=ROOT / "editorial-variants.json")
    search_parser = commands.add_parser("search")
    search_parser.add_argument("query")
    search_parser.add_argument("--limit", type=int, default=20)
    search_parser.add_argument("--reviewed-only", action="store_true")
    commands.add_parser("stats")
    export_parser = commands.add_parser("export")
    export_parser.add_argument("--output", type=Path, required=True)
    export_parser.add_argument("--curated", action="store_true")
    args = parser.parse_args()
    if args.command == "fetch":
        fetch(args.raw_dir)
        return
    if args.command == "build":
        print(json.dumps(build(args.db, args.raw_dir, args.editorial), ensure_ascii=False, indent=2))
        return
    con = sqlite3.connect(f"file:{args.db.resolve().as_posix()}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    try:
        if args.command == "stats":
            data = {row["key"]: json.loads(row["value"]) for row in con.execute("SELECT key,value FROM metadata ORDER BY key")}
        elif args.command == "search":
            # Quote terms instead of accepting arbitrary FTS query syntax.
            terms = normalize_name(args.query).split()
            if not terms:
                data = []
            else:
                match = " AND ".join('"' + term.replace('"', '""') + '"*' for term in terms)
                sql = "SELECT d.id,d.name,d.name_zh,d.status FROM dish_search s JOIN dishes d ON d.id=s.dish_id WHERE dish_search MATCH ?"
                if args.reviewed_only:
                    sql += " AND d.status='editorial_reviewed'"
                sql += " ORDER BY rank,d.name LIMIT ?"
                data = [dict(row) for row in con.execute(sql, (match, max(1, min(args.limit, 100))))]
        else:
            if args.curated:
                data = curated_export(con)
            else:
                data = {"schemaVersion": 1, "sources": SOURCE_METADATA, "qualityStatus": "Unreviewed candidate identities; not dietary recommendations", "items": []}
                for row in con.execute("SELECT * FROM dishes ORDER BY id"):
                    entry = dict(row)
                    entry["provenance"] = [dict(item) for item in con.execute("SELECT source_id,source_record_id,source_url FROM provenance WHERE dish_id=? ORDER BY source_id,source_record_id", (row["id"],))]
                    data["items"].append(entry)
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"Exported {len(data['items'])} entries to {args.output}")
            return
        print(json.dumps(data, ensure_ascii=False, indent=2))
    finally:
        con.close()


if __name__ == "__main__":
    main()
