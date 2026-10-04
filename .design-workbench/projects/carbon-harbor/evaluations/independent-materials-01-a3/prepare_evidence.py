import hashlib
import json
from pathlib import Path

from PIL import Image

ROOT = Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor")
OUT = ROOT / "evaluations" / "independent-materials-01-a3"
PACKET = ROOT / "evaluations" / "blind-packets" / "materials-01-a3-blind.json"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


packet = json.loads(PACKET.read_text(encoding="utf-8"))
canon = Path(packet["blindSpecificationEvidence"]["locator"])
assert digest(canon) == "de5f40b5f814b885eb765081ac63380fe33a11bf78b6edcd89c2fca7b6aa8aab"
artifacts = [
    {"file": str(PACKET), "sha256": digest(PACKET), "kind": "document",
     "purpose": "Inspected score-free packet; frozen criteria and exact source bindings."},
    {"file": str(canon), "sha256": digest(canon), "kind": "document",
     "purpose": "Read score-free canonical shell, firstBatch scenarios and fixture facts."},
]
sources = []
items = [(f"view-{i:02d}", image["file"], image["imageHash"],
          image["imageId"], image["attemptId"])
         for i, image in enumerate(packet["images"], 1)]
reference = packet["images"][0]["references"][0]
assert all(image["references"] == [reference] for image in packet["images"])
items.append(("reference", reference["file"], reference["imageHash"],
              reference["imageId"], "attempt-33de47c8-df8f-4af2-a882-b241ddf5a121"))
for label, filename, expected, image_id, attempt_id in items:
    source = Path(filename)
    assert source.is_relative_to(ROOT)
    actual = digest(source)
    assert actual == expected, (label, actual, expected)
    with Image.open(source) as image:
        assert image.size == (3840, 2160)
        assert image.format == "PNG"
        image.load()
        sources.append({
            "label": label, "file": str(source), "imageId": image_id,
            "attemptId": attempt_id, "sha256": actual,
            "width": image.width, "height": image.height, "format": "PNG",
            "inspection": "Hash/dimensions verified; original not directly submitted to functions.view.",
        })
        artifacts.append({"file": str(source), "sha256": actual, "kind": "image",
                          "purpose": "Verified original identity only; visually inspected through declared native-pixel derivatives."})
        overview = OUT / f"{label}-overview.jpg"
        image.convert("RGB").save(overview, quality=97, subsampling=0, optimize=True)
        artifacts.append({"file": str(overview), "sha256": digest(overview), "kind": "image",
                          "purpose": "Unscaled 3840x2160 quality-97 JPEG overview; lossy encoding, no resizing.",
                          "derivedFrom": str(source)})
        for name, box in [
            ("tl", (0, 0, 1920, 1080)),
            ("tr", (1920, 0, 3840, 1080)),
            ("bl", (0, 1080, 1920, 2160)),
            ("br", (1920, 1080, 3840, 2160)),
        ]:
            crop = OUT / f"{label}-{name}.png"
            image.crop(box).save(crop, format="PNG")
            artifacts.append({"file": str(crop), "sha256": digest(crop), "kind": "image",
                              "purpose": f"Lossless 1920x1080 native-pixel {name.upper()} quadrant, source box {box}.",
                              "derivedFrom": str(source)})
manifest = {
    "artifacts": artifacts,
    "successfulImageCalls": [],
    "originalSources": sources,
    "limitations": [
        "Original PNGs verified with SHA-256 and Pillow dimensions; not directly viewed with functions.view.",
        "Overview derivatives are JPEG quality 97 at original dimensions (not resized); PNG quadrants retain exact source pixels.",
        "Static materials cannot prove functioning interaction, runtime permission gates, real AIS, legal authority or approval.",
        "Review uses only the score-free packet, additional score-free canon and actual selected-reference/output derivatives. Original specification 177 locator is provenance only and was not read.",
        "Selected reference is visual-family evidence, not authoritative domain or geographic verification."
    ]
}
(OUT / "inspected-evidence.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"sources": sources, "artifacts": len(artifacts)}, indent=2))
