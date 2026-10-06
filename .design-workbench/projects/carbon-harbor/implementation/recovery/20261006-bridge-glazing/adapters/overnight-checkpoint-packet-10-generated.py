import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw

scratch = Path(__file__).parent
original = scratch / "overnight-checkpoint-unlabelled-10"
out = scratch / "overnight-checkpoint-blind-10"
original.mkdir()
out.mkdir()
manifest = []


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def save(source, name, crop=None, size=None):
    with Image.open(source) as loaded:
        image = loaded.convert("RGB")
        source_size = image.size
        if crop:
            image = image.crop(crop)
        if size:
            image = image.resize(size, Image.Resampling.LANCZOS)
        image.save(original / name)
        labelled = Image.new("RGB", (image.width, image.height + 36), "#071d2b")
        labelled.paste(image, (0, 36))
        ImageDraw.Draw(labelled).text((12, 10), name, fill="#ffffff", font_size=17)
        assert labelled.crop((0, 36, labelled.width, labelled.height)).tobytes() == image.tobytes()
        labelled.save(out / name)
    manifest.append(dict(file=name, source=str(source), sourceSha256=digest(source), sha256=digest(out / name),
                         unlabelledSha256=digest(original / name), originalSize=source_size, size=labelled.size,
                         crop=crop, native=size is None, paddingTop=36, contentPixelsUnchangedByLabelling=True))


scenarios = dict(overview="world-approved-overview", installation="world-reverse-installation",
                 finance="finance-same-portfolio", story="presentation-evidence-journey", shipment="shipment-tracking-declaration")
for label, captures_name, preview_name in [
    ("A", "overnight-09-captures", "overnight-09-preview"),
    ("B", "overnight-10-captures", "overnight-10-preview"),
]:
    folder = scratch / captures_name
    captures = json.loads((folder / "captures.json").read_text())
    assert captures["status"] == "CAPTURED" and len(captures["frames"]) == 56
    for frame in captures["frames"]:
        assert digest(folder / frame["file"]) == frame["sha256"]
    for name, scenario in scenarios.items():
        save(folder / f"native-{scenario}.png", f"{label}-{name}.png", size=(1920, 1080))
    save(folder / "native-presentation-evidence-journey.png", f"{label}-story-native.png", [2300, 1250, 3600, 2100])
    save(folder / "native-presentation-evidence-journey.png", f"{label}-bridge-native.png", [2910, 1464, 3330, 1844])
    save(folder / "native-presentation-evidence-journey.png", f"{label}-story-middle-native.png", [1700, 800, 3600, 1880])
    save(folder / "native-world-reverse-installation.png", f"{label}-installation-native.png", [850, 420, 2770, 1480])
    save(scratch / preview_name / "story-1440.png", f"{label}-story-medium.png", size=(1440, 900))
    save(scratch / preview_name / "story-1280.png", f"{label}-story-short.png", size=(1280, 720))
references = json.loads((scratch / "overnight-checkpoint-blind-09-mapping.json").read_text())
for name in ["overview", "installation", "story", "shipment"]:
    item = next(row for row in references if row["file"] == f"intent-{name}.png")
    source = Path(item["source"])
    assert digest(source) == item["sourceSha256"]
    save(source, f"intent-{name}.png", size=(1920, 1080))
assert len(manifest) == 26
with (scratch / "overnight-checkpoint-blind-10-mapping.json").open("x") as stream:
    json.dump(manifest, stream, indent=2)
with (out / "packet.json").open("x") as stream:
    json.dump(dict(
        scope="Anonymous integrated comparison against concept intent. A/B labels are not chronological. Read the visible filename band to identify every image; do not infer identity from tool-response order. Examine craft, whole-screen composition and native edges/materials. State ties when differences are not visible. Still images do not establish motion, functionality, performance or acceptance. Full screens and intent explicitly downsampled; native crops use identical unscaled rectangles. The 36px filename band is outside original pixels.",
        images=[{key: value for key, value in row.items() if key not in ["source", "sourceSha256"]} for row in manifest],
    ), stream, indent=2)
print(json.dumps(dict(packet=str(out), images=len(manifest))))
