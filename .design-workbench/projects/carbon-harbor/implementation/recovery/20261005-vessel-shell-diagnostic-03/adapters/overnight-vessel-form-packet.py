import hashlib
import json
from pathlib import Path
from PIL import Image

scratch = Path(__file__).parent
out = scratch / "overnight-vessel-form-blind-03"
out.mkdir(exist_ok=False)
manifest = []
mapping = json.loads((scratch / "overnight-native-01-mapping.json").read_text())

def save(source, name, native=False):
    with Image.open(source) as image:
        original_size = list(image.size)
        if not native:
            image.thumbnail((1920, 1080), Image.Resampling.LANCZOS)
        image.save(out / name)
        size = list(image.size)
    manifest.append({"file": name, "source": str(source), "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                     "sha256": hashlib.sha256((out / name).read_bytes()).hexdigest(),
                     "originalSize": original_size, "size": size, "native": native})

for label, variant in [("A", "tapered-shell"), ("B", "prior-shell"), ("C", "control")]:
    folder = scratch / "overnight-vessel-form-poc-03" / variant
    for subject in ["shipment", "installation"]:
        for time in [0, 12]:
            save(folder / f"{subject}-{time}-0-native.png", f"{label}-{subject}-{time}.png", True)
    save(folder / "ship-hero-native.png", f"{label}-enlarged-ship.png", True)
for name in ["installation", "shipment"]:
    item = next(row for row in mapping if row["file"] == f"intent-{name}.png")
    source = Path(item["source"])
    assert hashlib.sha256(source.read_bytes()).hexdigest() == item["sourceSha256"]
    save(source, f"intent-{name}.png")
(scratch / "overnight-vessel-form-blind-03-mapping.json").write_text(json.dumps(manifest, indent=2))
print(json.dumps({"packet": str(out), "images": len(manifest)}))
