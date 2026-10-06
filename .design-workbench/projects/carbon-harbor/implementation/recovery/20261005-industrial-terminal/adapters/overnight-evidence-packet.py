from pathlib import Path
from PIL import Image, ImageChops
import hashlib
import json

scratch = Path(__file__).parent
project = Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor")
output = scratch / "overnight-native-01"
output.mkdir()
metadata = json.loads((project / "project.json").read_text(encoding="utf-8"))
variants = {item["id"]: item for round in metadata["rounds"] for item in round["variants"]}
records = []
cases = [
    ("overview", "image-584fcd3d-d598-4612-9051-598c6b89e387", "native-world-approved-overview.png"),
    ("shipment", "image-01bfa64d-a7d7-4309-bafa-ee998bcb93f2", "native-shipment-tracking-declaration.png"),
    ("installation", "image-bb41b6c9-88f2-49a3-8d0c-c64e07eb9f89", "native-world-reverse-installation.png"),
    ("story", "image-4674a6b6-026a-4a31-902b-a4367d32b555", "native-presentation-evidence-journey.png"),
]
for label, reference_id, capture in cases:
    reference = variants[reference_id]
    ref_path = project / reference["imagePath"]
    assert hashlib.sha256(ref_path.read_bytes()).hexdigest() == reference["sha256"]
    actual_path = scratch / "six-hour-13-captures" / capture
    for category, source in [("intent", ref_path), ("actual", actual_path)]:
        name = f"{category}-{label}.png"
        with Image.open(source) as image:
            original = image.size
            image.thumbnail((1920, 1080), Image.Resampling.LANCZOS)
            image.save(output / name)
            size = image.size
        records.append({"file": name, "source": str(source), "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                        "sha256": hashlib.sha256((output / name).read_bytes()).hexdigest(),
                        "originalSize": original, "size": size,
                        "transform": "Aspect-preserving fit within1920x1080; no upscaling or crop"})
    for area, box in [
        ("central-native", (800, 240, 2400, 1440)),
        ("inspector-native", (3140, 350, 3760, 930)),
    ]:
        if label == "story" and area == "inspector-native":
            continue
        name = f"actual-{label}-{area}.png"
        with Image.open(actual_path) as image:
            crop = image.crop(box)
            crop.save(output / name)
        records.append({"file": name, "source": str(actual_path),
                        "sourceSha256": hashlib.sha256(actual_path.read_bytes()).hexdigest(),
                        "sha256": hashlib.sha256((output / name).read_bytes()).hexdigest(),
                        "box": box, "transform": "Native-pixel1:1 crop; no resampling"})
(scratch / "overnight-native-01-mapping.json").write_text(json.dumps(records, indent=2))

differences = scratch / "overnight-differences-01"
differences.mkdir()
comparison = json.loads((scratch / "six-hour-14-pixel-comparison.json").read_text())
result = []
for frame in comparison["frames"]:
    if frame["decodedRgbIdentical"]:
        continue
    before = Image.open(scratch / "six-hour-13-captures" / frame["file"]).convert("RGB")
    after = Image.open(scratch / "six-hour-14-captures" / frame["file"]).convert("RGB")
    r, g, b = ImageChops.difference(before, after).split()
    maximum = ImageChops.lighter(ImageChops.lighter(r, g), b)
    bbox = maximum.getbbox()
    histogram = maximum.histogram()
    box = (max(0, bbox[0] - 64), max(0, bbox[1] - 64),
           min(before.width, bbox[2] + 64), min(before.height, bbox[3] + 64))
    for label, image in [("before", before), ("after", after)]:
        image.crop(box).save(differences / f"{label}-{frame['file']}")
    mask = maximum.point(lambda x: 255 if x else 0)
    overlay = after.copy()
    overlay.paste((255, 40, 30), mask=mask)
    overlay.crop(box).save(differences / f"mask-{frame['file']}")
    result.append({"file": frame["file"], "box": box, "changedPixels": sum(histogram[1:]),
                   "changedPixelsAbove10": sum(histogram[11:]), "maximumChannelDifference": max(i for i, count in enumerate(histogram) if count)})
(differences / "report.json").write_text(json.dumps(result, indent=2))
print(json.dumps({"packet": str(output), "images": len(records), "differences": result}))
