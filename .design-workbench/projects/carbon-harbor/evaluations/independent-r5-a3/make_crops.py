import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).parent
manifest = json.loads((ROOT / "prepared-evidence.json").read_text(encoding="utf-8"))


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


rects = {
    "sines": (700, 420, 1400, 860),
    "barcelona": (1350, 380, 1910, 690),
    "tangier": (760, 785, 1600, 1150),
    "odesa": (2370, 245, 3055, 605),
    "sokhna": (2310, 970, 3055, 1390),
    "vessel": (1850, 720, 2790, 975),
    "legend": (210, 1780, 1530, 1980),
    "inspector": (3060, 130, 3835, 1765),
    "synthetic-header": (540, 0, 1070, 125),
    "timeline-transport": (770, 1990, 1950, 2155),
    "timeline-domain": (1950, 1990, 3000, 2155),
    "italy-greece": (1750, 450, 3050, 945),
}
all_crops = []
all_sheets = []
for source in manifest["originals"]:
    key = source["key"]
    with Image.open(source["file"]) as image:
        selected = rects if key != "reference" else {
            "sines": (700, 540, 1260, 860),
        }
        crops = {}
        for name, rectangle in selected.items():
            crop = image.crop(rectangle)
            path = ROOT / f"{key}-{name}.png"
            assert not path.exists()
            crop.save(path)
            crops[name] = crop
            all_crops.append({
                "id": f"a3-{key}-{name}", "key": key, "feature": name,
                "source": source["file"], "sourceSha256": source["actualSha256"],
                "rectangleXYXY": list(rectangle), "width": crop.width,
                "height": crop.height, "file": str(path), "sha256": sha(path),
                "pixelSha256": hashlib.sha256(crop.tobytes()).hexdigest(),
                "resized": False, "pixelDensity": "native 1:1", "format": "PNG",
            })
        if key == "reference":
            continue
        layouts = {
            "ports": [
                ("sines", 10, 35), ("barcelona", 880, 35),
                ("tangier", 10, 520), ("odesa", 880, 390),
                ("sokhna", 880, 795),
            ],
            "labels": [
                ("vessel", 10, 35), ("legend", 10, 335),
                ("synthetic-header", 10, 580),
                ("timeline-transport", 10, 750),
                ("timeline-domain", 10, 960),
            ],
        }
        for name, layout in layouts.items():
            width = max(x + crops[n].width for n, x, y in layout) + 10
            height = max(y + crops[n].height for n, x, y in layout) + 10
            sheet = Image.new("RGB", (width, height), "#edf0f4")
            draw = ImageDraw.Draw(sheet)
            for feature, x, y in layout:
                draw.text((x, y - 20), f"{key} / {feature} / native pixels 1:1", fill="#111111")
                sheet.paste(crops[feature], (x, y))
            path = ROOT / f"{key}-{name}-sheet.png"
            assert not path.exists()
            sheet.save(path)
            all_sheets.append({
                "id": f"a3-{key}-{name}-sheet", "file": str(path),
                "sha256": sha(path), "width": width, "height": height,
                "resized": False, "pastedAt": [
                    {"cropId": f"a3-{key}-{n}", "x": x, "y": y} for n, x, y in layout
                ],
            })
with (ROOT / "crop-evidence.json").open("x", encoding="utf-8") as handle:
    json.dump({"crops": all_crops, "sheets": all_sheets}, handle, indent=2)
print(f"Saved {len(all_crops)} native lossless crops and {len(all_sheets)} 1:1 sheets.")
