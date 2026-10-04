import hashlib
import json
from pathlib import Path

from PIL import Image

PROJECT = Path(__file__).resolve().parents[2]
OUTPUT = Path(__file__).resolve().parent
EVIDENCE = OUTPUT / "evidence"
PACKET = PROJECT / "evaluations" / "blind-packets" / "materials-01-a4-blind.json"
CANON = PROJECT / "evaluations" / "blind-packets" / "materials-01-a4-canon-blind.json"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def relative(path):
    return str(path.relative_to(PROJECT))


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


packet = json.loads(PACKET.read_text(encoding="utf-8-sig"))
assert digest(CANON) == "de5f40b5f814b885eb765081ac63380fe33a11bf78b6edcd89c2fca7b6aa8aab"
assert packet["revision"] == 222
assert len(packet["images"]) == 4
assert len(packet["criteria"]) == 8
EVIDENCE.mkdir(parents=True, exist_ok=False)
artifacts = [
    {"file": relative(PACKET), "sha256": digest(PACKET), "kind": "document", "role": "blind-packet"},
    {"file": relative(CANON), "sha256": digest(CANON), "kind": "document", "role": "score-free-canon"},
]
names = ["world-tangier", "shipments-026", "finance-annual", "alerts-priority"]
reference = packet["images"][0]["references"][0]
assert all(image["references"] == [reference] for image in packet["images"])
bindings = list(zip(names, packet["images"])) + [("selected-reference", reference)]
for name, binding in bindings:
    original = Path(binding["file"])
    actual_hash = digest(original)
    assert actual_hash == binding["imageHash"], name
    with Image.open(original) as image:
        image.load()
        width, height = image.size
        if name != "selected-reference":
            assert (width, height) == (binding["width"], binding["height"]) == (3840, 2160)
        artifacts.append({
            "file": relative(original), "sha256": actual_hash, "kind": "image",
            "role": "selected-reference-original" if name == "selected-reference" else "candidate-original",
            "imageId": binding["imageId"], "width": width, "height": height,
            "mode": image.mode, "hashAndDimensionsVerified": True, "directlyViewed": False,
        })
        overview = EVIDENCE / f"{name}-native-overview-q97.jpg"
        image.convert("RGB").save(overview, quality=97, subsampling=0)
        artifacts.append({
            "file": relative(overview), "sha256": digest(overview), "kind": "image",
            "role": "native-jpeg-overview", "source": relative(original),
            "width": width, "height": height, "quality": 97, "resized": False,
        })
        boxes = {
            "top-left": (0, 0, width // 2, height // 2),
            "top-right": (width // 2, 0, width, height // 2),
            "bottom-left": (0, height // 2, width // 2, height),
            "bottom-right": (width // 2, height // 2, width, height),
        }
        for quadrant, box in boxes.items():
            crop = image.crop(box)
            target = EVIDENCE / f"{name}-native-{quadrant}.png"
            crop.save(target)
            with Image.open(target) as check:
                check.load()
                assert check.size == crop.size
                assert check.mode == crop.mode
                assert check.tobytes() == crop.tobytes()
            artifacts.append({
                "file": relative(target), "sha256": digest(target), "kind": "image",
                "role": "lossless-native-quadrant", "source": relative(original),
                "width": crop.width, "height": crop.height, "cropBox": list(box),
                "resized": False, "pixelEqualityVerified": True,
            })
        print(name, width, height, actual_hash)
write_json(OUTPUT / "artifact-inventory.json", {"artifacts": artifacts})
write_json(OUTPUT / "frozen-criteria.json", {
    "expectedRevision": packet["revision"], "roundId": packet["roundId"],
    "checker": "materials-blind-a4", "policyHash": packet["policyHash"],
    "criteria": packet["criteria"], "evidence": packet["evidence"],
    "policyEvidenceQualification": "canonical-specification-177 is historical provenance only and was not read or cited.",
    "blindPacketFile": relative(PACKET), "blindPacketHash": digest(PACKET),
    "blindCanonicalFile": relative(CANON), "blindCanonicalHash": digest(CANON),
})
