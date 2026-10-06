import hashlib
import json
from pathlib import Path
from PIL import Image
import numpy as np

scratch = Path(__file__).parent
source = scratch / "overnight-primitive-batching-02"
points = []
for scene in ["installation", "story"]:
    for time, index in [(0, 0), (12, 1)]:
        file = f"{scene}-{time}-{index}-native.png"
        a = np.asarray(Image.open(source / "control" / file).convert("RGB")).astype(np.int16)
        b = np.asarray(Image.open(source / "combined" / file).convert("RGB")).astype(np.int16)
        delta = np.abs(a - b)
        ys, xs = np.where(np.any(delta != 0, axis=2))
        points.append({"file": file, "scene": scene, "time": time,
                       "controlSha256": hashlib.sha256((source / "control" / file).read_bytes()).hexdigest(),
                       "candidateSha256": hashlib.sha256((source / "combined" / file).read_bytes()).hexdigest(),
                       "points": [{"xy": [int(x), int(y)], "maxChannel": int(delta[y, x].max())}
                                  for y, x in zip(ys, xs)]})
with (scratch / "overnight-primitive-ray-points-01.json").open("x") as stream:
    json.dump(points, stream, indent=2)
