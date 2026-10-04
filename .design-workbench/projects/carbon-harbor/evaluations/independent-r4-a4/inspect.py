import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor")
OUT = ROOT / "evaluations" / "independent-r4-a4"
PACKET = ROOT / "evaluations" / "review-packets" / "r4-a4.json"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


packet = json.loads(PACKET.read_text(encoding="utf-8-sig"))
manifest = {
    "packet": str(PACKET),
    "packetHash": digest(PACKET),
    "policyHash": packet["policyHash"],
    "coordinateConvention": "Native pixel [left, top, right, bottom], right/bottom exclusive.",
    "cropMethod": "Pillow Image.crop, no scaling or enhancement.",
    "originals": [],
    "policyEvidence": [],
    "references": [],
    "derived": [],
}


def verify(path, expected, dimensions=None):
    path = Path(path)
    actual = digest(path)
    assert actual == expected, str(path)
    entry = {"locator": str(path), "sha256": actual, "hashMatched": True}
    if path.suffix.lower() == ".png":
        with Image.open(path) as im:
            entry["dimensions"] = list(im.size)
            if dimensions:
                assert im.size == tuple(dimensions), str(path)
    return entry


def crop(im, box, filename, source, label):
    path = OUT / filename
    im.crop(box).save(path)
    entry = {
        "id": filename.removesuffix(".png"),
        "kind": "image",
        "locator": str(path),
        "description": label,
        "sha256": digest(path),
        "sourceLocator": source["locator"],
        "sourceSha256": source["sha256"],
        "nativeCrop": list(box),
        "dimensions": [box[2] - box[0], box[3] - box[1]],
        "rescaled": False,
    }
    manifest["derived"].append(entry)


for ev in packet["evidence"]:
    entry = verify(ev["locator"], ev["sha256"])
    entry["id"] = ev["id"]
    manifest["policyEvidence"].append(entry)

reference = packet["images"][0]["references"][0]
source = verify(reference["file"], reference["imageHash"])
source["imageId"] = reference["imageId"]
manifest["references"].append(source)
with Image.open(reference["file"]) as im:
    preview = im.resize((1600, 900), Image.Resampling.LANCZOS)
    path = OUT / "reference-composition.png"
    preview.save(path)
    manifest["derived"].append({
        "id": "reference-composition",
        "kind": "image",
        "locator": str(path),
        "description": "Selected reference composition, 1600x900 downsample; not native-detail evidence.",
        "sha256": digest(path),
        "sourceLocator": source["locator"],
        "sourceSha256": source["sha256"],
        "dimensions": [1600, 900],
        "rescaled": True,
    })
    crop(im, (700, 440, 1800, 1200), "reference-main-port.png", source,
         "Selected reference native map-integrated western port geometry.")
    crop(im, (1810, 1300, 3070, 1990), "reference-selected-card.png", source,
         "Selected reference native lower selected-object card.")

boxes = {
    "west": (700, 330, 1550, 970),
    "islands": (1450, 360, 2530, 950),
    "east": (2200, 170, 3060, 940),
    "egypt": (2340, 920, 3060, 1460),
    "sahara": (740, 980, 1890, 1970),
    "foreground": (740, 1550, 1890, 1985),
    "inspector": (3070, 120, 3840, 1830),
    "card": (1880, 1380, 3050, 1985),
    "selection": (175, 375, 700, 640),
    "header": (0, 0, 1200, 145),
    "states": (750, 1990, 3020, 2160),
    "straits": (2150, 560, 2630, 930),
    "sicily-route": (1670, 500, 2220, 1000),
    "map-port": (770, 525, 1070, 830),
    "strait-basin": (2240, 420, 2700, 800),
}
for n, image in enumerate(packet["images"], 1):
    source = verify(image["file"], image["imageHash"], (image["width"], image["height"]))
    source.update({"variant": n, "imageId": image["imageId"], "attemptId": image["attemptId"]})
    manifest["originals"].append(source)
    preview_path = ROOT / "previews" / packet["roundId"] / (image["imageId"] + ".png")
    with Image.open(preview_path) as im:
        dimensions = list(im.size)
    manifest["derived"].append({
        "id": f"v{n}-composition",
        "kind": "image",
        "locator": str(preview_path),
        "description": "Existing refreshed composition preview; native details checked with original crops.",
        "sha256": digest(preview_path),
        "sourceLocator": source["locator"],
        "sourceSha256": source["sha256"],
        "dimensions": dimensions,
        "rescaled": True,
    })
    with Image.open(image["file"]) as im:
        for label, box in boxes.items():
            crop(im, box, f"v{n}-{label}.png", source, f"Variant {n}: native {label} inspection.")
        parts = [
            ("header", (0, 0, 1200, 145)),
            ("selection", (175, 375, 700, 640)),
            ("timeline-left", (750, 1990, 1885, 2160)),
            ("timeline-right", (1885, 1990, 3020, 2160)),
        ]
        sheet = Image.new("RGB", (1200, 850), "#ffffff")
        draw = ImageDraw.Draw(sheet)
        y = 0
        placements = []
        for label, box in parts:
            draw.text((4, y + 3), f"Variant {n} | {label} | native {box}", fill="#000000")
            y += 25
            sheet.paste(im.crop(box), (0, y))
            placements.append({"nativeCrop": list(box), "sheetOffset": [0, y], "label": label})
            y += box[3] - box[1]
        path = OUT / f"v{n}-state-sheet.png"
        sheet.save(path)
        manifest["derived"].append({
            "id": f"v{n}-state-sheet", "kind": "image", "locator": str(path),
            "description": f"Variant {n} labelled native header, selection and timeline strips; no pixel rescaling.",
            "sha256": digest(path), "sourceLocator": source["locator"],
            "sourceSha256": source["sha256"], "nativeCrops": placements,
            "dimensions": [1200, 850], "rescaled": False,
        })

(OUT / "inspection-manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
print(json.dumps({"originalsVerified": len(manifest["originals"]),
                  "derivedImages": len(manifest["derived"]),
                  "manifest": str(OUT / "inspection-manifest.json")}))
