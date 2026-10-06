import hashlib
import json
from pathlib import Path
from PIL import Image

scratch = Path(__file__).parent
packet = scratch / "six-hour-blind-07"
packet.mkdir()
records = []
sources = [(scratch / "six-hour-blind-05" / "intent-overview.png", "intent-overview.png")]
for label, variant in [("A", "residual-full"), ("B", "residual-half"), ("C", "control")]:
    for scenario, suffix in [("world-approved-overview", "overview"), ("route-simulation-keyframes", "route"), ("world-port-angle", "port")]:
        sources.append((scratch / "six-hour-elevation-normals-poc-01" / f"{variant}-{scenario}.png", f"{label}-{suffix}.png"))
for source, name in sources:
    destination = packet / name
    with Image.open(source) as image:
        original_size = image.size
        image.thumbnail((1920, 1080), Image.Resampling.LANCZOS)
        image.save(destination)
        size = image.size
    records.append({
        "source": str(source), "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "file": name, "sha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
        "originalSize": original_size, "size": size,
        "transformation": "Aspect-preserving Lanczos fit within1920x1080; no crop",
    })
(scratch / "six-hour-blind-07-mapping.json").write_text(json.dumps({
    "scope": "Fresh image-only comparison, not acceptance", "records": records,
}, indent=2), encoding="utf-8")
print(packet)
