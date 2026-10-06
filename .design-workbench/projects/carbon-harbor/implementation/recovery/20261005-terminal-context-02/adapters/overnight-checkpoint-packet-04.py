import hashlib
import json
from pathlib import Path
from PIL import Image

scratch = Path(__file__).parent
out = scratch / "overnight-checkpoint-blind-04"
out.mkdir(exist_ok=False)
manifest = []
scenarios = {"overview": "native-world-approved-overview", "installation": "native-world-reverse-installation",
             "finance": "native-finance-same-portfolio", "story": "native-presentation-evidence-journey",
             "shipment": "native-shipment-tracking-declaration"}
mapping = json.loads((scratch / "overnight-native-01-mapping.json").read_text())

def save(source, name, crop=None, native=False):
    with Image.open(source) as image:
        original_size = list(image.size)
        if crop:
            image = image.crop(crop)
        elif not native:
            image.thumbnail((1920, 1080), Image.Resampling.LANCZOS)
        image.save(out / name)
        size = list(image.size)
    manifest.append({"file": name, "source": str(source), "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                     "sha256": hashlib.sha256((out / name).read_bytes()).hexdigest(),
                     "originalSize": original_size, "size": size, "crop": crop, "native": native})

for label, iteration in [("A", "02"), ("B", "04")]:
    folder = scratch / f"overnight-{iteration}-captures"
    for name, frame in scenarios.items():
        save(folder / f"{frame}.png", f"{label}-{name}.png")
    save(folder / "native-world-reverse-installation.png", f"{label}-terminal-native.png", [850, 420, 2770, 1480])
    save(folder / "native-world-approved-overview.png", f"{label}-ports-native.png", [780, 710, 1910, 1260])
    save(scratch / f"overnight-{iteration}-preview-check" / "ship-closeup.png", f"{label}-ship-native.png", native=True)
for name in ["overview", "installation", "story", "shipment"]:
    item = next(row for row in mapping if row["file"] == f"intent-{name}.png")
    source = Path(item["source"])
    assert hashlib.sha256(source.read_bytes()).hexdigest() == item["sourceSha256"]
    save(source, f"intent-{name}.png")
(scratch / "overnight-checkpoint-blind-04-mapping.json").write_text(json.dumps(manifest, indent=2))
print(json.dumps({"packet": str(out), "images": len(manifest)}))
