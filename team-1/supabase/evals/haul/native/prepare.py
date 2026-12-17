"""Make the OCR fixtures and the corresponding 1024px image-route replay inputs."""

import argparse
import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
from make_receipts import photo, receipt


def prepare(output):
    fixtures = output / "fixtures"
    images = output / "images"
    fixtures.mkdir(parents=True, exist_ok=True)
    images.mkdir(exist_ok=True)
    cases = json.loads((HERE / "cases.json").read_text())["cases"]
    distinct = {}
    for case in cases:
        for line in case["lines"]:
            if line["expect"]:
                distinct.setdefault(line["expect"]["names"][0], line)
    plain = next(case for case in cases if case["id"] == "plain-grocery")
    milk = next(line for line in plain["lines"] if line["print"] == "2% MILK 2L")
    extra = [
        {"id": "long-receipt", "store": "NORTH GROCERY", "lines": list(distinct.values())[:24]},
        {"id": "repeated-purchases", "store": "NORTH GROCERY", "lines": [milk, *plain["lines"][:3], milk]},
    ]
    for case in extra:
        rng = random.Random(case["id"])
        photo(receipt(case, rng), rng).save(fixtures / f"{case['id']}.jpg", quality=85, optimize=True)
    for path in (HERE / "images").glob("*.jpg"):
        (fixtures / path.name).write_bytes(path.read_bytes())
    with Image.open(fixtures / "plain-grocery.jpg") as image:
        image.filter(ImageFilter.GaussianBlur(5)).save(fixtures / "blurred.jpg", quality=85)
        image.crop((0, 0, image.width, 4 * image.height // 7)).save(fixtures / "cropped.jpg", quality=85)
    for path in sorted(fixtures.glob("*.jpg")):
        with Image.open(path) as image:
            height = round(image.height * 1024 / image.width)
            image.resize((1024, height), Image.Resampling.BILINEAR).save(images / path.name, quality=70)
    degraded = [dict(plain, id=name) for name in ("blurred", "cropped")]
    (output / "cases.json").write_text(json.dumps({"cases": cases + extra + degraded}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    prepare(parser.parse_args().output)
