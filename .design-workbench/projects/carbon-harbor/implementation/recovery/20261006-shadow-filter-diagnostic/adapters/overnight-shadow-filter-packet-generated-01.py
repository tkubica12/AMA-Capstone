import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw

scratch = Path(__file__).parent
source = scratch / "overnight-shadow-filter-01"
original = scratch / "overnight-shadow-filter-unlabelled-01"
packet = scratch / "overnight-shadow-filter-blind-01"
original.mkdir()
packet.mkdir()
mapping = []


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def save(source_file, name, crop=None, size=None, variant=None):
    image = Image.open(source_file).convert("RGB")
    original_size = image.size
    if crop:
        image = image.crop(crop)
    if size:
        image = image.resize(size, Image.Resampling.LANCZOS)
    image.save(original / name)
    labelled = Image.new("RGB", (image.width, image.height + 36), "#071d2b")
    labelled.paste(image, (0, 36))
    ImageDraw.Draw(labelled).text((12, 10), name, fill="#ffffff", font_size=17)
    assert labelled.crop((0, 36, labelled.width, labelled.height)).tobytes() == image.tobytes()
    labelled.save(packet / name)
    mapping.append(dict(file=name, variant=variant, source=str(source_file), sourceSha256=digest(source_file),
                        sha256=digest(packet / name), unlabelledSha256=digest(original / name), originalSize=original_size,
                        size=labelled.size, crop=crop, native=size is None, paddingTop=36, contentPixelsUnchangedByLabelling=True))


report = json.loads((source / "report.json").read_text())
assert report["status"] == "CAPTURED" and report["controlNativeFramesMatchPrior"] == 9
roof = next(item for item in report["variants"][0]["roofSamples"] if item["scene"] == "story")
xs = [item["pixel"][0] for item in roof["samples"]]
ys = [item["pixel"][1] for item in roof["samples"]]
cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
half_width, half_height = max(120, (max(xs) - min(xs)) / 2 + 20), max(65, (max(ys) - min(ys)) / 2 + 20)
roof_crop = (int(cx - half_width), int(cy - half_height), int(cx + half_width + 1), int(cy + half_height + 1))
assert 0 <= roof_crop[0] < roof_crop[2] <= roof["width"]
assert 0 <= roof_crop[1] < roof_crop[3] <= roof["height"]
for record in report["variants"]:
    for capture in record["captures"]:
        assert digest(source / record["id"] / capture["file"]) == capture["sha256"]
for label, variant in [("A", "half-radius"), ("B", "zero-radius"), ("C", "control")]:
    for name, file, crop, size in [
        ("story-screen", "story-full.png", None, (1920, 1080)),
        ("story-context", "story-0-0-native.png", None, (1920, 988)),
        ("story-foreground-native", "story-0-0-native.png", (2320, 1180, 3560, 1880), None),
        ("story-foreground-later-native", "story-12-1-native.png", (2320, 1180, 3560, 1880), None),
        ("installation-native", "installation-0-0-native.png", (500, 200, 1700, 1050), None),
        ("vessel-native", "vessel-0-0-native.png", None, None),
        ("roof-native", "story-0-0-native.png", roof_crop, None),
    ]:
        save(source / variant / file, f"{label}-{name}.png", crop, size, variant)
references = json.loads((scratch / "overnight-checkpoint-blind-09-mapping.json").read_text())
for reference in [item for item in references if item["file"].startswith("intent-")]:
    original_path = Path(reference["source"])
    assert digest(original_path) == reference["sourceSha256"]
    save(original_path, reference["file"])
assert len(mapping) == 25
with (scratch / "overnight-shadow-filter-blind-01-mapping.json").open("x") as stream:
    json.dump(mapping, stream, indent=2)
with (packet / "packet.json").open("x") as stream:
    json.dump(dict(
        scope="Anonymous maritime scene comparison. A/B/C labels are not chronological. Use visible filename bands, not image-response order. Compare visible form, surface response, material separation and integration against concept intent. Prefer ties to unsupported differences. Native crops unscaled; Story screen/context explicitly downsampled. Later frame changes camera time. Stills do not establish motion, geometry changes, functionality, performance or acceptance.",
        images=[{key: value for key, value in item.items() if key not in ["source", "sourceSha256", "variant"]} for item in mapping],
    ), stream, indent=2)
print(json.dumps(dict(packet=str(packet), images=len(mapping))))
