import hashlib
import json
from pathlib import Path
from PIL import Image, ImageChops
import numpy as np

scratch = Path(__file__).parent
source = scratch / "overnight-primitive-batching-02"
output = scratch / "overnight-primitive-differences-01"
output.mkdir()
input_bytes = (source / "report.json").read_bytes()
report = json.loads(input_bytes)
results = []
for comparison in report["comparisons"]:
    if comparison["file"].endswith("-0-2-native.png"):
        continue
    name = comparison["file"]
    control = Image.open(source / "control" / name).convert("RGB")
    candidate = Image.open(source / comparison["variant"] / name).convert("RGB")
    a, b = np.asarray(control).astype(np.int16), np.asarray(candidate).astype(np.int16)
    delta = np.abs(a - b)
    changed = np.any(delta != 0, axis=2)
    ys, xs = np.where(changed)
    row = {**comparison, "dimensions": list(control.size),
           "changedPixels": int(changed.sum()), "maxChannel": int(delta.max()),
           "pixelsAbove1": int(np.any(delta > 1, axis=2).sum()),
           "pixelsAbove10": int(np.any(delta > 10, axis=2).sum()),
           "bounds": [int(xs.min()), int(ys.min()), int(xs.max() + 1), int(ys.max() + 1)] if len(xs) else None}
    if len(xs):
        y, x, _ = np.unravel_index(delta.argmax(), delta.shape)
        row["largestDeltaPixel"] = {"xy": [int(x), int(y)], "control": a[y, x].tolist(), "candidate": b[y, x].tolist()}
        crop = [max(0, int(x) - 180), max(0, int(y) - 150),
                min(control.width, int(x) + 181), min(control.height, int(y) + 151)]
        row["diagnosticCrop"] = crop
        prefix = f"{comparison['variant']}-{name.removesuffix('.png')}"
        control.crop(crop).save(output / f"{prefix}-control.png")
        candidate.crop(crop).save(output / f"{prefix}-candidate.png")
        ImageChops.difference(control, candidate).point(lambda value: min(255, value * 12)).crop(crop).save(output / f"{prefix}-difference-x12.png")
    results.append(row)
with (output / "report.json").open("x") as stream:
    json.dump({"input": str(source / "report.json"), "inputSha256": hashlib.sha256(input_bytes).hexdigest(),
               "scope": "Native pixel-difference counts and unchanged-scale largest-difference crops. Highlight amplification is diagnostic only, not original appearance or proof of harmlessness.",
               "comparisons": results}, stream, indent=2)
for row in results:
    print(json.dumps({key: row[key] for key in ["variant", "file", "changedPixels", "maxChannel", "pixelsAbove10", "bounds"]}))
