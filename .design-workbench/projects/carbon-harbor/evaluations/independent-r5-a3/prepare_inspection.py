import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).parent
PACKET = ROOT.parent / "blind-packets" / "r5-a3.json"


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write_new(path, data):
    with Path(path).open("x", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, indent=2)


packet = json.loads(PACKET.read_text(encoding="utf-8"))
sources = [
    {"key": f"v{i}", **item}
    for i, item in enumerate(packet["images"], 1)
] + [{"key": "reference", **packet["images"][0]["references"][0]}]
manifest = {
    "packet": {"file": str(PACKET), "sha256": sha(PACKET)},
    "originals": [],
    "overviews": [],
    "policyFiles": [],
    "crops": [],
    "sheets": [],
}
for source in sources:
    path = Path(source["file"])
    with Image.open(path) as image:
        actual = sha(path)
        assert actual == source["imageHash"], source["key"]
        manifest["originals"].append({
            **source,
            "actualWidth": image.width,
            "actualHeight": image.height,
            "actualSha256": actual,
            "bytes": path.stat().st_size,
            "directOriginalViewAttempted": False,
            "directOriginalViewReason": "Original exceeds 10 MB viewer limit; use same-dimension JPEG and native lossless crops.",
        })
        target = ROOT / (source["key"] + "-overview.jpg")
        assert not target.exists()
        image.convert("RGB").save(target, quality=97, subsampling=0)
        manifest["overviews"].append({
            "key": source["key"], "source": str(path), "file": str(target),
            "sha256": sha(target), "width": image.width, "height": image.height,
            "format": "JPEG", "quality": 97, "resized": False,
        })
for evidence in packet["evidence"]:
    if evidence["kind"] in ("document", "image"):
        path = Path(evidence["locator"])
        assert sha(path) == evidence["sha256"], evidence["id"]
        manifest["policyFiles"].append({
            **evidence, "actualSha256": sha(path), "bytes": path.stat().st_size,
        })
write_new(ROOT / "prepared-evidence.json", manifest)
print(json.dumps({"originals": len(sources), "overviews": manifest["overviews"]}, indent=2))
