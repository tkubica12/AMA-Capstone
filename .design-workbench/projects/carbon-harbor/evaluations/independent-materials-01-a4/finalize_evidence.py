import hashlib
import json
import os
from pathlib import Path

from PIL import Image

OUTPUT = Path(__file__).resolve().parent
PROJECT = OUTPUT.parents[1]
ROOT = PROJECT.parents[2]


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


inventory_path = OUTPUT / "inspected-evidence.json"
inspected = json.loads(inventory_path.read_text(encoding="utf-8"))
schema = ROOT / ".github" / "extensions" / "design-workbench" / "agent-review.mjs"
schema_relative = os.path.relpath(schema, PROJECT)
if not any(artifact["file"] == schema_relative for artifact in inspected["artifacts"]):
    inspected["artifacts"].append({
        "file": schema_relative, "sha256": digest(schema), "kind": "document",
        "role": "expressly-permitted-local-validator-schema",
        "description": "Read lines 1-180, including validateAgentReport and policy/evidence normalization, solely to validate this report.",
    })

actual_dimensions = []
pixel_checks = []
originals = {}
for artifact in inspected["artifacts"]:
    file = PROJECT / artifact["file"]
    assert digest(file) == artifact["sha256"], artifact["file"]
    if artifact["kind"] != "image":
        continue
    with Image.open(file) as image:
        image.load()
        assert image.size == (artifact["width"], artifact["height"])
        actual_dimensions.append({
            "file": artifact["file"], "sha256": digest(file),
            "width": image.width, "height": image.height, "mode": image.mode,
            "format": image.format,
        })
        if artifact["role"].endswith("original"):
            originals[artifact["file"]] = image.copy()

for artifact in inspected["artifacts"]:
    if artifact.get("role") != "lossless-native-quadrant":
        continue
    with Image.open(PROJECT / artifact["file"]) as quadrant:
        quadrant.load()
        expected = originals[artifact["source"]].crop(artifact["cropBox"])
        assert quadrant.mode == expected.mode
        assert quadrant.tobytes() == expected.tobytes()
        pixel_checks.append({"file": artifact["file"], "losslessSourcePixelEquality": True})

assert len(actual_dimensions) == 30
assert len(pixel_checks) == 20
readback = OUTPUT / "pillow-readback.json"
write_json(readback, {
    "imageDimensionsIndependentlyReopened": actual_dimensions,
    "losslessNativeQuadrantPixelChecks": pixel_checks,
    "imageArtifactCount": 30, "exactPixelComparisonCount": 20,
})
readback_relative = os.path.relpath(readback, PROJECT)
inspected["artifacts"] = [
    artifact for artifact in inspected["artifacts"] if artifact["file"] != readback_relative
]
inspected["artifacts"].append({
    "file": readback_relative, "sha256": digest(readback), "kind": "document",
    "role": "local-pillow-validation-measurements",
    "description": "Actual independent Pillow reopen dimensions/modes and all 20 source/quadrant lossless pixel-equality comparisons; not a tool-provenance proof.",
})
write_json(inventory_path, inspected)
print("Final independent Pillow readback: 30 image artifacts, 20 exact quadrant pixel comparisons, 34 inventoried artifacts.")
