"""Draws a fake till receipt for each case in cases.json, into images/<id>.jpg.

The receipts are made up, so the right answer for every line is known and no real photo is needed.
Each one gets a slight tilt, a grey background and some noise so it looks more like a phone photo.

  python3 supabase/evals/haul/make_receipts.py
"""

import json
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).parent
OUT = HERE / "images"
WIDTH = 520
MARGIN = 28
LINE = 30
FONT_PATHS = ["/System/Library/Fonts/Menlo.ttc", "/System/Library/Fonts/Courier.ttc"]


def font(size):
    for path in FONT_PATHS:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def receipt(case, rng):
    body, small, big = font(20), font(17), font(26)
    rows = []  # (text, right_text, font, centred)
    rows.append((case["store"], None, big, True))
    rows.append(("123 QUEEN ST W  TORONTO ON", None, small, True))
    rows.append((f"{rng.randint(1, 28):02d}/11/2026  {rng.randint(9, 20)}:{rng.randint(0, 59):02d}", None, small, True))
    rows.append(("-" * 36, None, small, True))
    total = 0.0
    for line in case["lines"]:
        rows.append((line["print"], line["price"], body, False))
        if line.get("sub"):
            rows.append(("   " + line["sub"], None, small, False))
        total += float(line["price"])
    tax = round(total * 0.13 * 0.4, 2)  # only some lines are taxed; any plausible number works
    rows.append(("-" * 36, None, small, True))
    rows.append(("SUBTOTAL", f"{total:.2f}", body, False))
    rows.append(("HST 13%", f"{tax:.2f}", body, False))
    rows.append(("TOTAL", f"{total + tax:.2f}", big, False))
    rows.append(("DEBIT  ****" + str(rng.randint(1000, 9999)), None, small, False))
    rows.append(("THANK YOU FOR SHOPPING", None, small, True))

    height = MARGIN * 2 + LINE * len(rows) + 20
    paper = Image.new("RGB", (WIDTH, height), (250, 248, 242))
    draw = ImageDraw.Draw(paper)
    y = MARGIN
    for text, right, f, centred in rows:
        if centred:
            w = draw.textlength(text, font=f)
            draw.text(((WIDTH - w) / 2, y), text, fill=(40, 40, 46), font=f)
        else:
            draw.text((MARGIN, y), text, fill=(40, 40, 46), font=f)
        if right:
            w = draw.textlength(right, font=f)
            draw.text((WIDTH - MARGIN - w, y), right, fill=(40, 40, 46), font=f)
        y += LINE
    return paper


def photo(paper, rng):
    # Put the receipt on a grey table, tilt it a little, soften it and add grain.
    bg = Image.new("RGB", (paper.width + 160, paper.height + 160), (118, 112, 104))
    tilted = paper.rotate(rng.uniform(-3, 3), expand=True, resample=Image.BICUBIC, fillcolor=(118, 112, 104))
    bg.paste(tilted, ((bg.width - tilted.width) // 2, (bg.height - tilted.height) // 2))
    bg = bg.filter(ImageFilter.GaussianBlur(0.6))
    noise = Image.effect_noise(bg.size, 18).convert("RGB")
    return Image.blend(bg, noise, 0.06)


def main():
    cases = json.loads((HERE / "cases.json").read_text())["cases"]
    OUT.mkdir(exist_ok=True)
    for case in cases:
        rng = random.Random(case["id"])  # same image every time
        photo(receipt(case, rng), rng).save(OUT / f"{case['id']}.jpg", quality=85, optimize=True)
        print("wrote", f"images/{case['id']}.jpg")


if __name__ == "__main__":
    main()
