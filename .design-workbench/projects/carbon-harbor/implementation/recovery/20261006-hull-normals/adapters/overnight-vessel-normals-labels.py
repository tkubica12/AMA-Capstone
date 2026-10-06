import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw

scratch = Path(__file__).parent
original = scratch / "overnight-vessel-normals-blind-01"
output = scratch / "overnight-vessel-normals-blind-labelled-01"
output.mkdir()
mapping = []
for file in sorted(original.glob("*.png")):
    image = Image.open(file).convert("RGB")
    labelled = Image.new("RGB", (image.width, image.height + 36), "#071d2b")
    labelled.paste(image, (0, 36))
    ImageDraw.Draw(labelled).text((12, 10), file.name, fill="#ffffff", font_size=17)
    assert labelled.crop((0, 36, labelled.width, labelled.height)).tobytes() == image.tobytes()
    labelled.save(output / file.name)
    mapping.append({"file": file.name, "source": str(file), "sourceSha256": hashlib.sha256(file.read_bytes()).hexdigest(),
                    "sha256": hashlib.sha256((output / file.name).read_bytes()).hexdigest(), "originalSize": image.size,
                    "size": labelled.size, "padding": {"top": 36}, "sourcePixelsUnchanged": True})
assert len(mapping) == 25
with (scratch / "overnight-vessel-normals-blind-labelled-01-mapping.json").open("x") as stream:
    json.dump(mapping, stream, indent=2)
sheet = Image.new("RGB", (1530, 396), "#071d2b")
for index, label in enumerate(["A", "B", "C"]):
    image = Image.open(output / f"{label}-bow-native.png")
    assert image.size == (510, 396)
    sheet.paste(image, (index * 510, 0))
sheet.save(scratch / "overnight-vessel-normals-bow-contact.png")
print(json.dumps({"packet": str(output), "images": len(mapping), "unalteredContentPixels": True}))
