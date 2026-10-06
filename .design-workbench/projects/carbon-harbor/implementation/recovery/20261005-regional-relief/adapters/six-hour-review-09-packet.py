import hashlib
import json
from pathlib import Path
from PIL import Image

scratch = Path(__file__).parent
packet = scratch / "six-hour-blind-09"
packet.mkdir()
records = []
sources = [(scratch / "six-hour-blind-05" / "intent-overview.png", "intent-overview.png")]
for label, variant in [("A", "regional-soft"), ("B", "control")]:
    for scenario in ["overview", "alpine-diagnostic", "route", "port"]:
        sources.append((scratch / "six-hour-regional-poc-01" / "captures" / f"{variant}-{scenario}.png", f"{label}-{scenario}.png"))
for source, name in sources:
    destination = packet / name
    with Image.open(source) as image:
        original_size = image.size
        image.thumbnail((1920, 1080), Image.Resampling.LANCZOS)
        image.save(destination)
        size = image.size
    records.append({"source": str(source), "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                    "file": name, "sha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
                    "originalSize": original_size, "size": size, "transformation": "Aspect-preserving Lanczos fit within1920x1080; no crop"})
(scratch / "six-hour-blind-09-mapping.json").write_text(json.dumps({
    "scope": "Fresh image-only regional component comparison, not acceptance", "records": records,
}, indent=2), encoding="utf-8")
print(packet)
