import hashlib
import json
from pathlib import Path
import numpy as np
from PIL import Image

scratch = Path(__file__).parent
folder = scratch / "overnight-preview-tile-phase-01"
probe = json.loads((folder / "report.json").read_text())
x, y, width, height = map(int, probe["frames"][0]["canvasRect"])
images = {}
for label, file in [("all", folder / "0-all.png"), ("inspector", folder / "1-inspector.png"),
                    ("source10", scratch / "overnight-10-captures" / "native-route-simulation-keyframes.png"),
                    ("candidate12", scratch / "overnight-12-captures" / "native-route-simulation-keyframes.png")]:
    with Image.open(file) as opened:
        image = opened.convert("RGBA")
        if label in ["source10", "candidate12"]:
            image = image.crop((x, y, x + width, y + height))
        images[label] = np.asarray(image)
comparisons = []
for left, right in [("all", "inspector"), ("all", "source10"), ("inspector", "source10"),
                    ("all", "candidate12"), ("inspector", "candidate12")]:
    delta = np.abs(np.subtract(images[left], images[right], dtype=np.int16))
    comparisons.append(dict(left=left, right=right, pixels=int(np.count_nonzero(np.any(delta, axis=2))),
                            maxChannel=int(delta.max())))
report = dict(scope="Exact pixel attribution of the candidate12 route difference to dirty-tile packing in unchanged source10.",
              probeReportSha256=hashlib.sha256((folder / "report.json").read_bytes()).hexdigest(),
              crop=[x, y, width, height], comparisons=comparisons,
              limitation="Does not explain historical candidate14, text-only Story differences or every GPU arithmetic difference.")
with (scratch / "overnight-tile-attribution-01.json").open("x") as file:
    json.dump(report, file, indent=2)
print(json.dumps(report))
