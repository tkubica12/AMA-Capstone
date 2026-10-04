from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import hashlib
import json

ROOT = Path(__file__).parent
PACKET = ROOT.parent / "blind-packets" / "r5-a5.json"
packet = json.loads(PACKET.read_text(encoding="utf-8-sig"))
font = ImageFont.load_default(size=20)
small = ImageFont.load_default(size=16)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def crop(source, identity, label, rectangle):
    image = Image.open(source).crop(rectangle)
    target = ROOT / f"{identity}-{label}.png"
    image.save(target)
    record = {
        "id": f"r5-a5-{identity}-{label}",
        "source": str(source),
        "sourceSha256": sha(source),
        "rectangleXYXY": rectangle,
        "dimensions": list(image.size),
        "locator": str(target),
        "sha256": sha(target),
        "bytes": target.stat().st_size,
        "noResize": True,
    }
    crops.append(record)
    return image, record


def sheet(identity, image_id, attempt_id, image_hash, kind, rows):
    width = max(sum(im.width + 30 for _, im, _ in row) + 20 for row in rows)
    height = 160 + sum(max(im.height for _, im, _ in row) + 65 for row in rows)
    canvas = Image.new("RGB", (width, height), "#eef2f5")
    draw = ImageDraw.Draw(canvas)
    draw.text((20, 12), f"r5-a5 / {identity} / {kind} / LOSSLESS NATIVE CROPS", font=font, fill="#152537")
    draw.text((20, 42), image_id, font=small, fill="#152537")
    draw.text((20, 68), attempt_id, font=small, fill="#152537")
    draw.text((20, 94), f"original SHA256 {image_hash}", font=small, fill="#152537")
    draw.text((20, 120), "All source pixels pasted 1:1; labels are outside crops. No original altered.", font=small, fill="#152537")
    placements = []
    y = 160
    for row in rows:
        x = 20
        for label, im, record in row:
            draw.text((x, y), label, font=font, fill="#152537")
            draw.text((x, y + 24), str(record["rectangleXYXY"]), font=small, fill="#152537")
            canvas.paste(im, (x, y + 50))
            placements.append({"cropId": record["id"], "pasteXY": [x, y + 50], "noResize": True})
            x += im.width + 30
        y += max(im.height for _, im, _ in row) + 65
    path = ROOT / f"{identity}-{kind}-sheet.png"
    canvas.save(path)
    sheets.append({
        "id": f"r5-a5-{identity}-{kind}-sheet",
        "locator": str(path),
        "dimensions": list(canvas.size),
        "sha256": sha(path),
        "bytes": path.stat().st_size,
        "placements": placements,
        "labelsOutsideSourcePixels": True,
    })


crops = []
sheets = []
port_rectangles = {
    "sines": [710, 560, 1380, 880],
    "barcelona": [1370, 390, 1920, 740],
    "tangier": [800, 770, 1650, 1120],
    "odesa": [2400, 290, 2990, 580],
    "sokhna-and-suez": [2350, 970, 3070, 1390],
    "vessel-and-complete-local-label": [1580, 650, 2550, 970],
}
ui_rectangles = {
    "inspector": [3050, 115, 3840, 1780],
    "demo-header": [0, 0, 1200, 120],
    "transport-timeline": [750, 1990, 1890, 2160],
    "documentation-calculation-timeline": [1900, 1990, 3060, 2160],
    "lower-left-map-legend-area": [170, 1780, 700, 1970],
    "central-map-caption-area": [1560, 740, 2130, 960],
    "selected-card-header": [1940, 1380, 3050, 1470],
    "selected-card-footer": [1940, 1840, 3050, 1960],
}
for entry in packet["images"]:
    identity = entry["imageId"]
    source = Path(entry["file"])
    pcs = {name: crop(source, identity, name, rect) for name, rect in port_rectangles.items()}
    rows = [
        [(name, *pcs[name]) for name in ("sines", "barcelona")],
        [(name, *pcs[name]) for name in ("tangier", "odesa")],
        [(name, *pcs[name]) for name in ("sokhna-and-suez", "vessel-and-complete-local-label")],
    ]
    sheet(identity, entry["imageId"], entry["attemptId"], entry["imageHash"], "ports", rows)
    ucs = {name: crop(source, identity, name, rect) for name, rect in ui_rectangles.items()}
    inspector, inspector_record = ucs.pop("inspector")
    right_height = sum(im.height + 65 for im, _ in ucs.values())
    canvas = Image.new("RGB", (2050, max(1830, right_height + 160)), "#eef2f5")
    d = ImageDraw.Draw(canvas)
    for y, text in [(12, identity), (42, entry["attemptId"]), (72, entry["imageHash"]),
                    (102, "r5-a5 / native inspector, domain states, complete captions / no resize")]:
        d.text((20, y), text, font=small, fill="#152537")
    d.text((20, 160), "Complete working inspector", font=font, fill="#152537")
    canvas.paste(inspector, (20, 195))
    placements = [{"cropId": inspector_record["id"], "pasteXY": [20, 195], "noResize": True}]
    y = 160
    for name, (im, record) in ucs.items():
        d.text((840, y), name, font=font, fill="#152537")
        d.text((840, y + 24), str(record["rectangleXYXY"]), font=small, fill="#152537")
        canvas.paste(im, (840, y + 50))
        placements.append({"cropId": record["id"], "pasteXY": [840, y + 50], "noResize": True})
        y += im.height + 65
    target = ROOT / f"{identity}-ui-sheet.png"
    canvas.save(target)
    sheets.append({"id": f"r5-a5-{identity}-ui-sheet", "locator": str(target),
                   "dimensions": list(canvas.size), "sha256": sha(target),
                   "bytes": target.stat().st_size, "placements": placements,
                   "labelsOutsideSourcePixels": True})

reference = packet["images"][0]["references"][0]
ref_im, ref_record = crop(Path(reference["file"]), "selected-reference", "sines", [710, 560, 1380, 880])
sheet("selected-reference", reference["imageId"], "attempt-4580837d-7a81-4c68-9eb8-0ba0faeb02ff",
      reference["imageHash"], "sines", [[("Selected reference: working port and separate heritage context", ref_im, ref_record)]])
(ROOT / "crop-metadata.json").write_text(json.dumps({"crops": crops, "sheets": sheets}, indent=2), encoding="utf-8")
print(json.dumps({"crops": len(crops), "sheets": sheets}, indent=2))
