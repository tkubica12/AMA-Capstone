import hashlib
import json
from pathlib import Path
from PIL import Image

ROOT = Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor")
OUT = ROOT / "evaluations" / "independent-materials-01-a2"
PACKET = ROOT / "evaluations" / "blind-packets" / "materials-01-a2-blind.json"


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


packet = json.loads(PACKET.read_text(encoding="utf-8"))
canonical = Path(packet["blindSpecificationEvidence"]["locator"])
assert sha(canonical) == "de5f40b5f814b885eb765081ac63380fe33a11bf78b6edcd89c2fca7b6aa8aab"
sources = [(f"view-{i:02}", item["file"], item["imageHash"])
           for i, item in enumerate(packet["images"], 1)]
reference = packet["images"][0]["references"][0]
sources.append(("reference", reference["file"], reference["imageHash"]))
artifacts = []
verified = []
for prefix, filename, expected_hash in sources:
    source = Path(filename)
    assert source.is_relative_to(ROOT)
    assert sha(source) == expected_hash
    with Image.open(source) as original:
        original.load()
        assert original.size == (3840, 2160)
        verified.append({"file": str(source), "sha256": expected_hash,
                         "width": original.width, "height": original.height,
                         "inspection": "Original hash/dimensions verified; visual inspection through declared unscaled derivatives."})
        overview = OUT / f"{prefix}-overview.jpg"
        original.convert("RGB").save(overview, quality=97, subsampling=0)
        artifacts.append({"file": str(overview), "sha256": sha(overview), "kind": "image",
                          "purpose": "Native-dimension quality-97 JPEG full-composition inspection; no resizing.",
                          "derivedFrom": str(source)})
        quadrants = {"tl": (0, 0, 1920, 1080), "tr": (1920, 0, 3840, 1080),
                     "bl": (0, 1080, 1920, 2160), "br": (1920, 1080, 3840, 2160)}
        for label, box in quadrants.items():
            crop = original.crop(box)
            target = OUT / f"{prefix}-{label}.png"
            crop.save(target)
            assert Image.open(target).size == (1920, 1080)
            artifacts.append({"file": str(target), "sha256": sha(target), "kind": "image",
                              "purpose": f"Lossless native-pixel {label} quadrant; original crop box {box}; no resizing.",
                              "derivedFrom": str(source)})
artifacts.append({"file": str(canonical), "sha256": sha(canonical), "kind": "document",
                  "purpose": "Actually read score-free canonical firstBatch scenarios, shell order and fixture facts; provenance-only original specification not opened."})
metadata = {"artifacts": artifacts, "sourceImages": verified,
            "derivation": "Existing Pillow; quality=97, subsampling=0 RGB JPEG overview at 3840x2160; four lossless 1920x1080 PNG quadrants; no scaling/upscaling."}
(OUT / "derivative-metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
for artifact in artifacts:
    print(Path(artifact["file"]).name, artifact["sha256"])
