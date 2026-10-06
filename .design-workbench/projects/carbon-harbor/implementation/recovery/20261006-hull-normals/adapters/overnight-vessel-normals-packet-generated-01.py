import hashlib
import json
from pathlib import Path
from PIL import Image

scratch = Path(__file__).parent
source = scratch / "overnight-vessel-normals-01"
packet = scratch / "overnight-vessel-normals-blind-01"
packet.mkdir()
mapping = []
for label, variant in [("A", "control"), ("B", "hull-foredeck-normals"), ("C", "hull-normals")]:
    for name, original, crop, size in [
        ("story-screen", "story-full.png", None, (1920, 1080)),
        ("story-context", "story-0-0-native.png", None, (1920, 988)),
        ("story-foreground-native", "story-0-0-native.png", (2320, 1180, 3560, 1880), None),
        ("story-foreground-later-native", "story-12-1-native.png", (2320, 1180, 3560, 1880), None),
        ("installation-native", "installation-0-0-native.png", (500, 200, 1700, 1050), None),
        ("vessel-native", "vessel-0-0-native.png", None, None),
        ("bow-native", "story-0-0-native.png", (2420, 1480, 2930, 1840), None),
    ]:
        original_path = source / variant / original
        image = Image.open(original_path).convert("RGB")
        original_size = image.size
        if crop:
            image = image.crop(crop)
        if size:
            image = image.resize(size, Image.Resampling.LANCZOS)
        name = f"{label}-{name}.png"
        image.save(packet / name)
        mapping.append({"file": name, "variant": variant, "source": str(original_path), "sourceSha256": hashlib.sha256(original_path.read_bytes()).hexdigest(),
                        "sha256": hashlib.sha256((packet / name).read_bytes()).hexdigest(), "originalSize": original_size, "size": image.size, "crop": crop, "native": size is None})
references = json.loads((scratch / "overnight-checkpoint-blind-08-mapping.json").read_text())
for reference in [item for item in references if item["file"].startswith("intent-")]:
    original_path = Path(reference["source"])
    assert hashlib.sha256(original_path.read_bytes()).hexdigest() == reference["sourceSha256"]
    image = Image.open(original_path).convert("RGB")
    name = reference["file"]
    image.save(packet / name)
    mapping.append({"file": name, "source": str(original_path), "sourceSha256": reference["sourceSha256"], "sha256": hashlib.sha256((packet / name).read_bytes()).hexdigest(),
                    "originalSize": image.size, "size": image.size, "crop": None, "native": True})
assert len(mapping) == 25
with (scratch / "overnight-vessel-normals-blind-01-mapping.json").open("x") as stream:
    json.dump(mapping, stream, indent=2)
print(json.dumps({"packet": str(packet), "images": len(mapping), "files": [item["file"] for item in mapping]}))
