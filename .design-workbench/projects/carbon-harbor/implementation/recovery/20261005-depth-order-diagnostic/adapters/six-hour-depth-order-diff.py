from pathlib import Path
from PIL import Image, ImageChops, ImageEnhance
import json

source = Path(__file__).parent / "six-hour-depth-order-poc-02"
output = Path(__file__).parent / "six-hour-depth-order-pixels"
output.mkdir()
records = []
for scenario in ["world-approved-overview", "route-simulation-keyframes", "world-port-angle"]:
    before = Image.open(source / f"control-{scenario}.png").convert("RGB")
    after = Image.open(source / f"early-ground-{scenario}.png").convert("RGB")
    difference = ImageChops.difference(before, after)
    r, g, b = difference.split()
    mask = ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda x: 255 if x > 10 else 0)
    overlay = after.copy()
    overlay.paste((255, 40, 30), mask=mask)
    overlay.thumbnail((1920, 1080), Image.Resampling.LANCZOS)
    overlay.save(output / f"{scenario}-changed-pixels.png")
    counts = []
    for y in range(6):
        for x in range(8):
            box = (x * before.width // 8, y * before.height // 6, (x + 1) * before.width // 8, (y + 1) * before.height // 6)
            count = mask.crop(box).histogram()[255]
            if count:
                counts.append({"column": x, "row": y, "changed": count})
    records.append({"scenario": scenario, "cells": counts})
(output / "counts.json").write_text(json.dumps(records, indent=2))
