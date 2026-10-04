import hashlib
import json
from pathlib import Path

from PIL import Image


ROOT = Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor")
PACKET_PATH = ROOT / "evaluations" / "review-packets" / "r4-a3.json"
OUT = ROOT / "evaluations" / "independent-r4-a3"
OUT.mkdir(parents=True, exist_ok=True)
packet = json.loads(PACKET_PATH.read_text(encoding="utf-8-sig"))


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def verify(path, expected_hash, expected_dimensions=None):
    actual_hash = digest(path)
    if actual_hash != expected_hash:
        raise ValueError(f"Hash mismatch: {path}")
    result = {"path": str(path), "sha256": actual_hash}
    if Path(path).suffix.lower() == ".png":
        with Image.open(path) as image:
            result["dimensions"] = list(image.size)
            if expected_dimensions and image.size != tuple(expected_dimensions):
                raise ValueError(f"Dimension mismatch: {path}: {image.size}")
    return result


manifest = {
    "packet": {"path": str(PACKET_PATH), "sha256": digest(PACKET_PATH)},
    "policyHash": packet["policyHash"],
    "originals": [],
    "policyEvidence": [],
    "references": [],
    "derived": [],
}
for evidence in packet["evidence"]:
    manifest["policyEvidence"].append(verify(evidence["locator"], evidence["sha256"]))

references = {}
for index, item in enumerate(packet["images"], start=1):
    original = verify(item["file"], item["imageHash"], [item["width"], item["height"]])
    original.update(imageId=item["imageId"], attemptId=item["attemptId"], variant=index)
    manifest["originals"].append(original)
    preview = ROOT / "previews" / packet["roundId"] / (item["imageId"] + ".png")
    with Image.open(preview) as image:
        if image.size != (1600, 900):
            raise ValueError(f"Preview dimensions mismatch: {preview}")
    manifest["derived"].append({
        "id": f"v{index}-composition",
        "path": str(preview),
        "sha256": digest(preview),
        "dimensions": [1600, 900],
        "sourceSha256": item["imageHash"],
        "purpose": "Refreshed composition preview; not native text/detail evidence",
    })
    for reference in item["references"]:
        references[reference["imageId"]] = reference

for ref_id, reference in references.items():
    verified = verify(reference["file"], reference["imageHash"])
    verified["imageId"] = ref_id
    manifest["references"].append(verified)
    with Image.open(reference["file"]) as image:
        image.thumbnail((1600, 900), Image.Resampling.LANCZOS)
        path = OUT / "selected-reference-composition.png"
        image.save(path)
    manifest["derived"].append({
        "id": "selected-reference-composition",
        "path": str(path),
        "sha256": digest(path),
        "dimensions": list(image.size),
        "sourceSha256": reference["imageHash"],
    })

# The boxes are native pixel coordinates: no resampling is applied to crops.
boxes = {
    "header": (0, 0, 3840, 230),
    "map-west": (430, 230, 1770, 1300),
    "map-center": (1550, 230, 2780, 1350),
    "map-east": (2380, 230, 3200, 1510),
    "africa-west": (430, 1130, 1850, 1830),
    "africa-east": (1720, 1110, 3200, 1830),
    "inspector-top": (3090, 210, 3840, 1190),
    "inspector-bottom": (3090, 1120, 3840, 2160),
    "lower-card": (390, 1630, 2280, 2160),
    "navigation": (0, 230, 550, 1660),
    "egypt-suez": (2470, 950, 3090, 1500),
    "domain-states": (1930, 1980, 3140, 2160),
    "photo-card": (1450, 1380, 3070, 1980),
    "sines-port": (720, 440, 1250, 970),
    "western-mediterranean": (1050, 630, 1820, 1120),
    "route-egypt": (2230, 850, 3030, 1460),
}
for index, item in enumerate(packet["images"], start=1):
    with Image.open(item["file"]) as image:
        for name, box in boxes.items():
            path = OUT / f"v{index}-{name}.png"
            crop = image.crop(box)
            crop.save(path)
            manifest["derived"].append({
                "id": f"v{index}-{name}",
                "path": str(path),
                "sha256": digest(path),
                "dimensions": list(crop.size),
                "sourceSha256": item["imageHash"],
                "box": list(box),
                "resampled": False,
            })

for reference in references.values():
    with Image.open(reference["file"]) as image:
        box = (710, 380, 1530, 1050)
        path = OUT / "selected-reference-native-west.png"
        crop = image.crop(box)
        crop.save(path)
        manifest["derived"].append({
            "id": "selected-reference-native-west",
            "path": str(path),
            "sha256": digest(path),
            "dimensions": list(crop.size),
            "sourceSha256": reference["imageHash"],
            "box": list(box),
            "resampled": False,
        })

item = packet["images"][3]
box = (850, 1660, 2810, 2010)
path = OUT / "v4-saharan-foreground.png"
with Image.open(item["file"]) as image:
    crop = image.crop(box)
    crop.save(path)
manifest["derived"].append({
    "id": "v4-saharan-foreground",
    "path": str(path),
    "sha256": digest(path),
    "dimensions": list(crop.size),
    "sourceSha256": item["imageHash"],
    "box": list(box),
    "resampled": False,
})

(OUT / "inspection-manifest.json").write_text(
    json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8"
)
print(json.dumps({
    "originals": manifest["originals"],
    "policyEvidence": manifest["policyEvidence"],
    "references": manifest["references"],
    "derivedCount": len(manifest["derived"]),
}, indent=2))
