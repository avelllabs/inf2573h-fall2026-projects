"""Import a verified menu snapshot into local SQLite and export JSON/CSV. No network."""
from __future__ import annotations

import argparse
import csv
from contextlib import closing
import json
import sqlite3
from pathlib import Path

from build_catalog import NUTRIENTS, validate


def import_catalog(catalog_path: Path, sources_path: Path, database_path: Path, replace=False) -> int:
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    manifest = json.loads(sources_path.read_text(encoding="utf-8"))
    if catalog.get("schema_version") != 1 or catalog.get("market") != "CA":
        raise ValueError("Only version 1 Canadian snapshots are supported")
    validate(catalog["items"])
    sources = {source["id"]: source for source in manifest["sources"] if source["status"] == "imported"}
    for item in catalog["items"]:
        source = sources.get(item["source_id"])
        if source is None or source["chain_id"] != item["chain_id"] or source["market"] != "CA":
            raise ValueError(f"Missing/mismatched provenance for {item['id']}")
        if source["checked_on"] != catalog["observed_on"]:
            raise ValueError("Catalog date does not match source verification date")
    if database_path.exists() and not replace:
        raise FileExistsError("Database exists; pass --replace for an intentional local refresh")
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database_path)) as db:
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS sources (id TEXT PRIMARY KEY, chain_id TEXT NOT NULL, market TEXT NOT NULL CHECK(market='CA'), source_json TEXT NOT NULL)")
        nutrient_columns = ", ".join(f"{key} REAL CHECK({key} IS NULL OR {key} >= 0)" for key in NUTRIENTS)
        db.execute(f"""CREATE TABLE IF NOT EXISTS menu_items (
            id TEXT PRIMARY KEY, chain_id TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL,
            market TEXT NOT NULL CHECK(market='CA'), source_id TEXT NOT NULL REFERENCES sources(id),
            serving_mass_g REAL, serving_volume_ml REAL, {nutrient_columns}, item_json TEXT NOT NULL
        )""")
        db.execute("CREATE INDEX IF NOT EXISTS menu_chain_category ON menu_items(chain_id, category)")
        db.execute("CREATE INDEX IF NOT EXISTS menu_name ON menu_items(name)")
        with db:
            db.execute("DELETE FROM menu_items")
            db.execute("DELETE FROM sources")
            db.execute("DELETE FROM metadata")
            meta = {key: value for key, value in catalog.items() if key != "items"}
            db.execute("INSERT INTO metadata VALUES (?, ?)", ("catalog", json.dumps(meta)))
            db.execute("INSERT INTO metadata VALUES (?, ?)", ("source_manifest", json.dumps(manifest)))
            db.executemany("INSERT INTO sources VALUES (?, ?, ?, ?)",
                           [(source["id"], source["chain_id"], source["market"], json.dumps(source, ensure_ascii=False)) for source in sources.values()])
            columns = ["id", "chain_id", "name", "category", "market", "source_id", "serving_mass_g", "serving_volume_ml", *NUTRIENTS, "item_json"]
            rows = []
            for item in catalog["items"]:
                rows.append([item["id"], item["chain_id"], item["name"], item["category"], item["market"], item["source_id"],
                             item["serving"]["mass_g"], item["serving"]["volume_ml"],
                             *[item["nutrients"][key] for key in NUTRIENTS], json.dumps(item, ensure_ascii=False)])
            db.executemany(f"INSERT INTO menu_items ({','.join(columns)}) VALUES ({','.join('?' for _ in columns)})", rows)
        if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or db.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("SQLite integrity or provenance reference check failed")
    return len(catalog["items"])


def export_catalog(database_path: Path, output_path: Path, output_format: str) -> int:
    if not database_path.is_file():
        raise FileNotFoundError(database_path)
    # mode=ro prevents an accidental empty database when an export path is mistyped.
    with closing(sqlite3.connect(database_path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        metadata = json.loads(db.execute("SELECT value FROM metadata WHERE key='catalog'").fetchone()[0])
        sources = {key: json.loads(value) for key, value in db.execute("SELECT id, source_json FROM sources")}
        items = [json.loads(row[0]) for row in db.execute("SELECT item_json FROM menu_items ORDER BY chain_id, category, name, id")]
    output_path.parent.mkdir(parents=True, exist_ok=True)
    if output_format == "json":
        output_path.write_text(json.dumps({**metadata, "items": items}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    elif output_format == "csv":
        fields = ["id", "chain_id", "market", "name", "category", "serving_label", "serving_mass_g", "serving_volume_ml",
                  *NUTRIENTS, "allergens_source_text", "source_url", "published_as_of", "checked_on", "source_locator"]
        with output_path.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=fields)
            writer.writeheader()
            for item in items:
                source = sources[item["source_id"]]
                writer.writerow({**{key: item[key] for key in ["id", "chain_id", "market", "name", "category", "allergens_source_text", "source_locator"]},
                                 "serving_label": item["serving"]["source_label"], "serving_mass_g": item["serving"]["mass_g"],
                                 "serving_volume_ml": item["serving"]["volume_ml"], **item["nutrients"],
                                 "source_url": source["data_url"], "published_as_of": source["published_as_of"], "checked_on": source["checked_on"]})
    else:
        raise ValueError(f"Unsupported export format: {output_format}")
    return len(items)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    importer = sub.add_parser("import")
    importer.add_argument("--catalog", type=Path, default=Path(__file__).with_name("menu-items.json"))
    importer.add_argument("--sources", type=Path, default=Path(__file__).with_name("sources.json"))
    importer.add_argument("--database", type=Path, required=True)
    importer.add_argument("--replace", action="store_true")
    exporter = sub.add_parser("export")
    exporter.add_argument("--database", type=Path, required=True)
    exporter.add_argument("--output", type=Path, required=True)
    exporter.add_argument("--format", choices=["json", "csv"], required=True)
    args = parser.parse_args()
    count = import_catalog(args.catalog, args.sources, args.database, args.replace) if args.command == "import" else export_catalog(args.database, args.output, args.format)
    print(json.dumps({"operation": args.command, "records": count}))


if __name__ == "__main__":
    main()
