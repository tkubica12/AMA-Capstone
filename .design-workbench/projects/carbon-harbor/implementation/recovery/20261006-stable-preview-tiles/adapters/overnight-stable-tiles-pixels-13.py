import hashlib
import json
from pathlib import Path
import numpy as np
from PIL import Image

scratch = Path(__file__).parent
base = scratch / "overnight-10-captures"
candidate = scratch / "overnight-13-captures"
old = json.loads((base / "captures.json").read_text())
new = json.loads((candidate / "captures.json").read_text())
report = dict(status="RUNNING", scope="Matched integrated source10 versus atlas-disposal-and-stable-tiles13. Raw pixel difference is not a causal GPU explanation or aesthetic judgment.",
              baselineReportSha256=hashlib.sha256((base / "captures.json").read_bytes()).hexdigest(),
              candidateReportSha256=hashlib.sha256((candidate / "captures.json").read_bytes()).hexdigest(),
              frames=[])
try:
    assert old["status"] == new["status"] == "CAPTURED"
    assert old["contractHash"] == new["contractHash"] and old["seed"] == new["seed"]
    assert len(old["frames"]) == len(new["frames"]) == 56
    for frame in new["frames"]:
        control = next(item for item in old["frames"] if item["id"] == frame["id"])
        for key in ["scenarioId", "selectedId", "actualPixels", "actualCamera", "miniatureCameras",
                    "devicePixelRatio", "simulationTime", "miniatureTime"]:
            assert control.get(key) == frame.get(key), (frame["id"], key)
        paths = [base / control["file"], candidate / frame["file"]]
        for file, record in zip(paths, [control, frame]):
            assert hashlib.sha256(file.read_bytes()).hexdigest() == record["sha256"]
        with Image.open(paths[0]) as a, Image.open(paths[1]) as b:
            delta = np.abs(np.subtract(np.asarray(a.convert("RGBA")), np.asarray(b.convert("RGBA")), dtype=np.int16))
        changed = np.any(delta != 0, axis=2)
        ys, xs = np.where(changed)
        report["frames"].append(dict(id=frame["id"], changedPixels=int(np.count_nonzero(changed)),
                                     maxChannel=int(delta.max()), baselineSha256=control["sha256"], candidateSha256=frame["sha256"],
                                     bounds=[int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1] if len(xs) else None))
    report["status"] = "COMPARED"
except Exception as error:
    report["status"] = "FAIL"
    report["error"] = repr(error)
    raise
finally:
    with (scratch / "overnight-stable-tiles-pixels-13.json").open("x") as output:
        json.dump(report, output, indent=2)
print(json.dumps(dict(status=report["status"], frames=len(report["frames"]),
                      exact=sum(item["changedPixels"] == 0 for item in report["frames"]),
                      changed=[item for item in report["frames"] if item["changedPixels"]])))
