import json
from pathlib import Path
import numpy as np
from PIL import Image

scratch = Path(__file__).parent
folder = scratch / "overnight-preview-tile-phase-01"
def pixels(file, crop=False):
    with Image.open(file) as image:
        image = image.convert("RGBA")
        if crop:
            image = image.crop((3158, 368, 3732, 728))
        return np.asarray(image, dtype=np.int16)

all_tiles = pixels(folder / "0-all.png")
single = pixels(folder / "1-inspector.png")
base = pixels(scratch / "overnight-10-captures" / "native-route-simulation-keyframes.png", True)
candidate = pixels(scratch / "overnight-12-captures" / "native-route-simulation-keyframes.png", True)
raw_delta, historical_delta = all_tiles - single, base - candidate
raw_changed = np.any(raw_delta != 0, axis=2)
historical_changed = np.any(historical_delta != 0, axis=2)
same_delta = np.all(raw_delta == historical_delta, axis=2)
unmatched = historical_changed & ~same_delta
ys, xs = np.where(unmatched)
report = dict(scope="Addendum; original raw-crop attribution report retained unchanged. Raw canvas and composited screenshot differ at77pixels, so original crops are not bit-exact matches.",
              rawChangedPixels=int(np.count_nonzero(raw_changed)),
              historicalChangedPixels=int(np.count_nonzero(historical_changed)),
              historicalChangesInsideRawChangeMask=int(np.count_nonzero(historical_changed & raw_changed)),
              historicalChangesWithExactSignedRGBAChange=int(np.count_nonzero(historical_changed & same_delta)),
              unmatchedHistoricalChanges=[dict(x=int(x), y=int(y), rawDelta=raw_delta[y,x].tolist(), screenshotDelta=historical_delta[y,x].tolist()) for x,y in zip(xs,ys)],
              identicalCompositingResiduals=bool(np.array_equal(base-all_tiles, candidate-single)),
              limitation="Rounded-corner/CSS compositing is a candidate explanation for raw-to-screen edge differences; no CSS cause is asserted without a specific check. Historical candidate14 and Story text differences remain separate.")
with (scratch / "overnight-tile-attribution-addendum-01.json").open("x") as file:
    json.dump(report, file, indent=2)
print(json.dumps(report))
