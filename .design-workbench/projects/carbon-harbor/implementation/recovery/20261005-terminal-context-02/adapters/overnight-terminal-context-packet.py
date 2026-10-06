import hashlib
import json
from pathlib import Path
from PIL import Image

scratch = Path(__file__).parent
out = scratch / "overnight-terminal-context-blind-01"
out.mkdir(exist_ok=False)
manifest = []

def record(source, name, box=None, expected=None):
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if expected:
        assert digest == expected
    with Image.open(source) as image:
        original_size = list(image.size)
        if box:
            image = image.crop(box)
        elif not name.endswith("-native.png"):
            image.thumbnail((1920, 1080), Image.Resampling.LANCZOS)
        image.save(out / name)
        size = list(image.size)
    manifest.append({"file": name, "source": str(source), "sourceSha256": digest,
                     "sha256": hashlib.sha256((out / name).read_bytes()).hexdigest(),
                     "originalSize": original_size, "size": size, "crop": box,
                     "transform": "native-pixel crop" if box else "native pixels" if name.endswith("-native.png") else "aspect preserving fit without upscale"})

mapping = json.loads((scratch / "overnight-industrial-blind-01-mapping.json").read_text())
reference = next(item for item in mapping if item["file"] == "intent-installation.png")
record(Path(reference["source"]), "intent-installation.png", expected=reference["sourceSha256"])
record(Path(reference["source"]), "intent-installation-native.png", [710, 200, 2690, 1640], reference["sourceSha256"])
for label, variant in [("A", "connected-yard"), ("B", "control")]:
    folder = scratch / "overnight-terminal-context-poc-01" / variant
    for source, name in [
        ("installation-full.png", "full.png"),
        ("installation-0-0-native.png", "installation-native.png"),
        ("installation-12-0-native.png", "installation-orbit-native.png"),
        ("sines-0-0-native.png", "sines-native.png"),
        ("sines-12-0-native.png", "sines-orbit-native.png"),
    ]:
        record(folder / source, f"{label}-{name}")
(scratch / "overnight-terminal-context-blind-01-mapping.json").write_text(json.dumps(manifest, indent=2))
print(json.dumps({"packet": str(out), "images": len(manifest)}))
