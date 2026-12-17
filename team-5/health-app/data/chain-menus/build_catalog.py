"""Normalize explicitly supplied official-source captures; never estimate absent facts.

Input files are source captures, not personal data. See README for capture provenance.
Optional dependency for Tim Hortons PDF extraction: pdfplumber.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
from pathlib import Path

NUTRIENTS = (
    "energy_kcal", "fat_g", "saturated_fat_g", "trans_fat_g", "cholesterol_mg",
    "sodium_mg", "carbohydrates_g", "fibre_g", "total_sugars_g", "protein_g",
    "calcium_mg", "potassium_mg", "iron_mg", "calcium_dv_percent", "iron_dv_percent",
)
WEB_LABELS = {
    "Calories": "energy_kcal", "Fat": "fat_g", "Saturated Fat": "saturated_fat_g",
    "Trans Fat": "trans_fat_g", "Cholesterol": "cholesterol_mg", "Sodium": "sodium_mg",
    "Carbohydrates": "carbohydrates_g", "Fiber": "fibre_g", "Sugars": "total_sugars_g",
    "Protein": "protein_g", "Calcium": "calcium_mg", "Potassium": "potassium_mg", "Iron": "iron_mg",
}
SUBWAY_SECTIONS = {
    '6" Steak Subs', '6" Chicken Subs', '6" Classics Subs', '6" Deli Subs', '6" Veggie Subs',
    '6" Fresh Fit', 'Classics Wraps', 'SALADS', '6" Limited Time Offer/Regional Salads**',
    'Power Bowls', '6" Breakfast Sandwiches', 'Breakfast Wraps', 'Breakfast Ciabatta',
    'Sandwich Condiments & Add ons', 'Seasonings (amount on 6-inch sub, salad or wrap)',
    'Vegetables (amount on 6-inch sub or wrap)', 'Cheese (amount on 6-inch sandwich, salad or wrap)',
    'Individual Proteins (amount on 6" sub, wrap and salad, double values for footlong)',
    'Cookies & Desserts', 'Sides', 'Soup** ( 8oz/255 ml bowl)',
}


def number(value: str | None) -> int | float | None:
    """Unknown stays null; don't turn %, '<', '-' or qualifiers into false precision."""
    if value is None or value.strip() in {"", "-", "N/A"}:
        return None
    if not re.fullmatch(r"\d+(?:\.\d+)?", value.strip()):
        raise ValueError(f"Unsupported source numeric value: {value!r}")
    result = float(value)
    return int(result) if result.is_integer() else result


def record(chain: str, name: str, category: str, source_id: str, locator: str,
           grams: int | float | None, values: dict, allergens: str | None = None) -> dict:
    name = re.sub(r"\s+", " ", name).strip()
    category = re.sub(r"\s+", " ", category).strip()
    identity = f"{chain}|{category}|{name}|{grams}"
    return {
        "id": f"{chain}-{hashlib.sha256(identity.encode()).hexdigest()[:16]}",
        "chain_id": chain, "market": "CA", "name": name, "category": category,
        "serving": {"source_label": f"{category}: {name}", "mass_g": grams, "volume_ml": None},
        "nutrients": {key: values.get(key) for key in NUTRIENTS},
        "allergens_source_text": allergens,
        "source_id": source_id, "source_locator": locator,
        "configuration": "published_standard_serving",
    }


def capture_lines(path: Path) -> list[dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    lines = payload["lines"]
    ordinals = [line["line"] for line in lines]
    if ordinals != list(range(len(lines))):
        raise ValueError(f"Incomplete or reordered page capture: {path.name}")
    return lines


def recipe_unlimited(path: Path, chain: str, source_id: str) -> list[dict]:
    result, current, category = [], None, ""

    def finish():
        if current and current["values"]:
            if current["grams"] is None or current["values"].get("energy_kcal") is None:
                raise ValueError(f"Incomplete nutrition panel: {chain} {current['name']}")
            if len(current["values"]) != len(WEB_LABELS):
                raise ValueError(f"Expected 13 nutrient facts: {chain} {current['name']}")
            result.append(record(chain, current["name"], current["category"], source_id,
                                 f"Official page heading: {current['name']}; capture line {current['line']}",
                                 current["grams"], current["values"], current["allergens"]))

    for line in capture_lines(path):
        text = line["text"].strip()
        if text.startswith("## "):
            finish()
            current = None
            category = text[3:]
        elif text.startswith("### "):
            finish()
            current = None
            name = text[4:]
            if name.startswith("[Button:"):
                category = name.removeprefix("[Button:").removesuffix("]").strip()
            else:
                current = {"name": name, "category": category, "line": line["line"],
                           "grams": None, "values": {}, "allergens": None}
        elif current and text.startswith("ALLERGENS:"):
            current["allergens"] = text.removeprefix("ALLERGENS:").strip()
        elif current and text.startswith("* "):
            if not any(text.startswith(f"* {label} ") for label in ["Serving Size", *WEB_LABELS]):
                continue  # Site navigation/footer bullets are not food facts.
            fact = re.fullmatch(r"\* (.+?) (\d+(?:\.\d+)?) (g|mg|Cals)", text)
            if not fact:
                raise ValueError(f"Unrecognized fact: {chain} {text}")
            label, value, unit = fact.groups()
            if label == "Serving Size":
                if unit != "g":
                    raise ValueError(f"Unexpected serving unit: {unit}")
                current["grams"] = number(value)
            elif label in WEB_LABELS:
                key = WEB_LABELS[label]
                expected = "Cals" if key == "energy_kcal" else key.rsplit("_", 1)[-1]
                if unit != expected or key in current["values"]:
                    raise ValueError(f"Unexpected or repeated nutrient: {text}")
                current["values"][key] = number(value)
    finish()
    return result


def subway(path: Path) -> list[dict]:
    result, category = [], ""
    keys = ["mass_g", *NUTRIENTS[:10], "calcium_dv_percent", "iron_dv_percent"]
    for line in capture_lines(path):
        text = line["text"].strip()
        # The PDF reading order joins two page-break footnotes to the next data row.
        text = text.removeprefix("October 2026")
        text = text.removeprefix('(one footlong=two 6" servings). ')
        if text in SUBWAY_SECTIONS:
            category = text
            continue
        if text.startswith("Snackwiches Values include"):
            category = "Snackwiches"
            continue
        if text.startswith("Breads Double values"):
            category = "Breads (6-inch portions where specified)"
            continue
        row = re.fullmatch(r"(.+?)\s+((?:\d+(?:\.\d+)?\s+){12}\d+(?:\.\d+)?)", text)
        if not row:
            continue
        if not category:
            raise ValueError(f"Missing Subway category for {text}")
        name, raw_values = row.groups()
        values = dict(zip(keys, map(number, raw_values.split()), strict=True))
        result.append(record("subway", name, category, "subway-ca-october-2026",
                             f"PDF page {line['page']}, category {category}, row {name}",
                             values.pop("mass_g"), values))
    return result


def tim_hortons(path: Path) -> list[dict]:
    import pdfplumber
    result, category = [], ""
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages[1:]:
            tables = page.extract_tables()
            if len(tables) != 1:
                raise ValueError(f"Tim Hortons PDF page {page.page_number}: expected one table")
            for row_index, cells in enumerate(tables[0]):
                if len(cells) != 11:
                    raise ValueError(f"Unexpected column count on PDF page {page.page_number}")
                name = re.sub(r"\s+", " ", cells[0] or "").strip()
                if name == "Menu Item":
                    continue
                if all(value is None or value.strip() == "" for value in cells[1:]):
                    if name:
                        category = name
                    continue
                if not name or not category:
                    raise ValueError("Tim Hortons row needs a name and section")
                values = dict(zip(NUTRIENTS[:10], map(number, cells[1:]), strict=True))
                if any(value is None for value in values.values()):
                    raise ValueError(f"Incomplete Tim Hortons row: {name}")
                result.append(record("tim-hortons", name, category, "tim-hortons-ca-july-2026",
                                     f"PDF page {page.page_number}, table row {row_index + 1}", None, values))
    return result


def validate(items: list[dict]) -> None:
    ids = set()
    for item in items:
        if any(not isinstance(item.get(key), str) or not item[key] for key in ["id", "chain_id", "name", "category", "source_id", "source_locator"]):
            raise ValueError("Each item needs explicit identity, serving context and provenance")
        if item["id"] in ids:
            raise ValueError(f"Duplicate published serving: {item['id']} {item['name']}")
        ids.add(item["id"])
        if item["market"] != "CA" or set(item["nutrients"]) != set(NUTRIENTS):
            raise ValueError("Unexpected market or nutrient schema")
        for value in [*item["nutrients"].values(), item["serving"]["mass_g"], item["serving"]["volume_ml"]]:
            if value is not None and (type(value) not in (int, float) or not math.isfinite(value) or value < 0):
                raise ValueError("Nutrients and servings must be finite nonnegative source numbers or null")
        # Missing nutrients deliberately do not become zeros or calculated estimates.


def merge_exact_duplicates(items: list[dict]) -> list[dict]:
    merged = {}
    for item in items:
        existing = merged.get(item["id"])
        if existing is None:
            merged[item["id"]] = item
            continue
        without_locator = lambda row: {key: value for key, value in row.items() if key != "source_locator"}
        if without_locator(existing) != without_locator(item):
            raise ValueError(f"Conflicting source rows: {item['id']}")
        existing["source_locator"] += "; also " + item["source_locator"]
    return list(merged.values())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--captures", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--observed-on", required=True, help="Actual verification date, YYYY-MM-DD")
    args = parser.parse_args()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", args.observed_on):
        parser.error("--observed-on must be YYYY-MM-DD")
    items = [
        *recipe_unlimited(args.captures / "harveys-complete-lines.json", "harveys", "harveys-ca-web-2026-10-09"),
        *recipe_unlimited(args.captures / "swisschalet-complete-lines.json", "swiss-chalet", "swiss-chalet-ca-web-2026-10-09"),
        *subway(args.captures / "subway-complete-lines.json"),
        *tim_hortons(args.captures / "timhortons-ca-current.pdf"),
    ]
    items = merge_exact_duplicates(items)
    validate(items)
    payload = {"schema_version": 1, "observed_on": args.observed_on, "market": "CA", "items": items}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    counts = {chain: sum(item["chain_id"] == chain for item in items) for chain in sorted({item["chain_id"] for item in items})}
    print(json.dumps({"records": len(items), "chains": counts}, indent=2))


if __name__ == "__main__":
    main()
