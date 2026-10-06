from pathlib import Path
from PIL import Image, ImageChops
import hashlib
import json

scratch = Path(__file__).parent
before_root = scratch / "six-hour-13-captures"
after_root = scratch / "six-hour-14-captures"
before = json.loads((before_root / "captures.json").read_text())
after = json.loads((after_root / "captures.json").read_text())
assert before["status"] == after["status"] == "CAPTURED"
assert len(before["frames"]) == len(after["frames"]) == 56
records = []
for previous, current in zip(before["frames"], after["frames"]):
    assert previous["file"] == current["file"]
    old_path, new_path = before_root / previous["file"], after_root / current["file"]
    assert hashlib.sha256(old_path.read_bytes()).hexdigest() == previous["sha256"]
    assert hashlib.sha256(new_path.read_bytes()).hexdigest() == current["sha256"]
    old_image, new_image = Image.open(old_path).convert("RGB"), Image.open(new_path).convert("RGB")
    assert old_image.size == new_image.size
    bbox = ImageChops.difference(old_image, new_image).getbbox()
    records.append({"file": current["file"], "width": new_image.width, "height": new_image.height,
                    "oldPngSha256": previous["sha256"], "newPngSha256": current["sha256"],
                    "decodedRgbIdentical": bbox is None, "changedBounds": bbox})
result = {"status": "PASS" if all(frame["decodedRgbIdentical"] for frame in records) else "FAIL",
          "scope": "Exact decoded RGB comparison of all56 frozen/native frames; no tolerance or excluded region",
          "frames": records}
with (scratch / "six-hour-14-pixel-comparison.json").open("x") as stream:
    json.dump(result, stream, indent=2)
print(json.dumps({"status": result["status"], "frames": len(records),
                  "different": [frame["file"] for frame in records if not frame["decodedRgbIdentical"]]}))
assert result["status"] == "PASS"
