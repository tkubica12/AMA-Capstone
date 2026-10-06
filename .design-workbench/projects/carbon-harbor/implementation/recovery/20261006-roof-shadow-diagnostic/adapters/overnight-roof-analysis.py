import hashlib
import json
from collections import Counter
from pathlib import Path
from PIL import Image, ImageChops

root = Path(__file__).parent / "overnight-roof-isolation-01"
report = json.loads((root / "report.json").read_text())
output = root / "pixel-analysis"
output.mkdir()
summary = {"scope": "Exact native pixels sampled at actual projected roof points. Geometric rays do not reproduce PCF filtering or bias; disagreement near boundaries is not automatically an error.", "scenes": []}
for scene in ["installation", "story", "vessel"]:
    sample_set = next(item for item in report["variants"][0]["roofSamples"] if item["scene"] == scene)
    visible = [point for point in sample_set["samples"] if point["visible"]]
    images = {variant["id"]: Image.open(root / variant["id"] / f"{scene}-0-0-native.png").convert("RGB") for variant in report["variants"]}
    pixels = {key: image.load() for key, image in images.items()}
    points = []
    for point in visible:
        x, y = [round(value) for value in point["pixel"]]
        values = {key: list(data[x, y]) for key, data in pixels.items()}
        delta = max(abs(a - b) for a, b in zip(values["control"], values["no-roof-shadow"]))
        weather_delta = max(abs(a - b) for a, b in zip(values["control"], values["no-roof-weathering"]))
        points.append({"row": point["row"], "column": point["column"], "pixel": [x, y], "geometricallyOccluded": bool(point["occluder"]), "rgb": values, "shadowDelta": delta, "weatherDelta": weather_delta})
    xs, ys = zip(*(point["pixel"] for point in visible))
    box = [max(0, int(min(xs)) - 40), max(0, int(min(ys)) - 55), min(sample_set["width"], int(max(xs)) + 40), min(sample_set["height"], int(max(ys)) + 75)]
    for key, image in images.items():
        image.crop(box).save(output / f"{scene}-{key}-roof-native.png")
    shadowed = [point for point in points if point["geometricallyOccluded"]]
    clear = [point for point in points if not point["geometricallyOccluded"]]
    def stats(items):
        return {"count": len(items), "meanShadowDifference": sum(point["shadowDelta"] for point in items) / max(1, len(items)),
                "differenceOver10": sum(point["shadowDelta"] > 10 for point in items),
                "meanWeatherDifference": sum(point["weatherDelta"] for point in items) / max(1, len(items))}
    changes = {}
    for key, image in images.items():
        if key == "control":
            continue
        diff = ImageChops.difference(images["control"], image)
        changes[key] = {"bbox": diff.getbbox(), "changedPixels": sum(any(pixel) for pixel in diff.getdata())}
    casters = Counter((point["occluder"]["geometry"], str(point["occluder"]["parameters"])) for point in visible if point["occluder"])
    summary["scenes"].append({"scene": scene, "crop": box, "shadowedSamples": stats(shadowed), "clearSamples": stats(clear), "wholeCanvasChanges": changes,
                              "occluderTypes": [{"geometry": key[0], "parameters": key[1], "count": count} for key, count in casters.items()], "points": points})
summary["crops"] = [{"file": file.name, "sha256": hashlib.sha256(file.read_bytes()).hexdigest()} for file in sorted(output.glob("*.png"))]
with (output / "analysis.json").open("x") as stream:
    json.dump(summary, stream, indent=2)
print(json.dumps([{key: value for key, value in scene.items() if key != "points"} for scene in summary["scenes"]], indent=2))
