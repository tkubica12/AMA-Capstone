import hashlib
import json
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parent
PACKET = ROOT.parent / "review-packets" / "r4-a5.json"
packet = json.loads(PACKET.read_text(encoding="utf-8"))
manifest = {"coordinateConvention": "original pixels; left, top, right, bottom; right/bottom exclusive", "files": []}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def save_crop(source, image, evidence_id, box):
    destination = ROOT / f"{evidence_id}.png"
    image.crop(box).save(destination)
    manifest["files"].append({
        "id": evidence_id,
        "kind": "image",
        "locator": str(destination),
        "description": f"Unscaled native crop of {source.name}; original coordinates {list(box)}.",
        "sha256": digest(destination),
        "source": str(source),
        "sourceSha256": digest(source),
        "box": list(box),
        "dimensions": [box[2] - box[0], box[3] - box[1]],
        "unscaled": True,
    })


common = {
    "map-west": (690, 160, 1760, 1130),
    "map-central": (1510, 170, 2540, 1120),
    "map-northeast": (2220, 130, 3060, 960),
    "egypt": (2240, 890, 3060, 1600),
    "route-west": (1240, 500, 2200, 1080),
    "route-east": (2030, 810, 2980, 1310),
    "arid-foreground": (730, 1100, 1900, 2100),
    "demo-header": (500, 0, 1100, 145),
    "inspector-top": (3060, 130, 3840, 1020),
    "inspector-bottom": (3060, 1020, 3840, 1770),
}
cards = [
    (1940, 1460, 3050, 2040),
    (1880, 1380, 3050, 1970),
    (2630, 1650, 3840, 2160),
]
for ordinal, record in enumerate(packet["images"], 1):
    source = Path(record["file"])
    assert digest(source) == record["imageHash"], source
    with Image.open(source) as image:
        assert image.size == (record["width"], record["height"])
        destination = ROOT / f"{ordinal}-verified-composition.png"
        image.resize((1600, 900), Image.Resampling.LANCZOS).save(destination)
        manifest["files"].append({
            "id": f"{ordinal}-verified-composition",
            "kind": "image",
            "locator": str(destination),
            "description": "1600x900 composition derived directly from the hash-verified current original; not native-resolution evidence.",
            "sha256": digest(destination),
            "source": str(source),
            "sourceSha256": record["imageHash"],
            "dimensions": [1600, 900],
            "unscaled": False,
        })
        for name, box in common.items():
            save_crop(source, image, f"{ordinal}-{name}", box)
        save_crop(source, image, f"{ordinal}-selected-card", cards[ordinal - 1])
        if ordinal == 2:
            save_crop(source, image, "2-timeline-left", (0, 1980, 1970, 2160))
            save_crop(source, image, "2-timeline-right", (1900, 1980, 3840, 2160))
            save_crop(source, image, "2-card-native", (2630, 1650, 3840, 2160))
        if ordinal == 3:
            save_crop(source, image, "3-card-native", (1880, 1380, 3050, 1970))
            save_crop(source, image, "3-timeline-left", (0, 1980, 1970, 2160))
            save_crop(source, image, "3-timeline-right", (1900, 1980, 3840, 2160))
reference = packet["images"][0]["references"][0]
source = Path(reference["file"])
assert digest(source) == reference["imageHash"]
with Image.open(source) as image:
    preview = ROOT / "selected-reference-composition.png"
    image.resize((1600, 900), Image.Resampling.LANCZOS).save(preview)
    manifest["files"].append({
        "id": "selected-reference-composition",
        "kind": "image",
        "locator": str(preview),
        "description": "1600x900 composition preview derived from the verified selected reference; not native-resolution evidence.",
        "sha256": digest(preview),
        "source": str(source),
        "sourceSha256": reference["imageHash"],
        "dimensions": [1600, 900],
        "unscaled": False,
    })
    save_crop(source, image, "selected-reference-map", (700, 360, 2200, 1320))
    save_crop(source, image, "selected-reference-layout", (2350, 800, 3840, 1850))
for record in packet["evidence"]:
    if record["kind"] != "image":
        continue
    source = Path(record["locator"])
    assert digest(source) == record["sha256"]
    with Image.open(source) as image:
        save_crop(source, image, f"{record['id']}-west-native", (0, 0, 1150, 1485))
        save_crop(source, image, f"{record['id']}-east-native", (1050, 0, 2070, 1485))
(ROOT / "crop-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
print(f"Generated {len(manifest['files'])} evidence images and crop-manifest.json.")
