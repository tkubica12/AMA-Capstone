import hashlib
import json
from pathlib import Path

from PIL import Image, __version__ as pillow_version


ROOT = Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor")
OUT = ROOT / "evaluations" / "independent-materials-01-a5"
EVIDENCE = OUT / "evidence"
PACKET_PATH = ROOT / "evaluations" / "blind-packets" / "materials-01-a5-blind.json"
CANON_PATH = ROOT / "evaluations" / "blind-packets" / "materials-01-a5-canon-blind.json"
CANON_HASH = "de5f40b5f814b885eb765081ac63380fe33a11bf78b6edcd89c2fca7b6aa8aab"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def relative(path):
    return str(path.relative_to(ROOT))


def main():
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    packet = json.loads(PACKET_PATH.read_text(encoding="utf-8"))
    assert packet["revision"] == 230
    assert len(packet["images"]) == 3
    assert len(packet["criteria"]) == 8
    assert digest(CANON_PATH) == CANON_HASH
    artifacts = [
        {"file": relative(PACKET_PATH), "sha256": digest(PACKET_PATH), "role": "score-free-blind-packet"},
        {"file": relative(CANON_PATH), "sha256": digest(CANON_PATH), "role": "score-free-canonical-specification"},
    ]
    sources = [(name, Path(item["file"]), item["imageHash"]) for name, item in
               zip(("world", "shipments", "alerts"), packet["images"])]
    reference = packet["images"][0]["references"][0]
    sources.append(("reference", Path(reference["file"]), reference["imageHash"]))
    for name, path, expected_hash in sources:
        actual_hash = digest(path)
        assert actual_hash == expected_hash, name
        with Image.open(path) as original:
            original.load()
            width, height = original.size
            assert (width, height) == (3840, 2160), name
            artifacts.append({
                "file": relative(path), "sha256": actual_hash,
                "role": "selected-style-reference-original" if name == "reference" else "candidate-original",
                "view": name, "width": width, "height": height, "format": original.format,
                "inspection": "Hash and native dimensions verified with installed Pillow; original not directly viewed.",
            })
            overview = EVIDENCE / f"{name}-overview-q97.jpg"
            original.convert("RGB").save(overview, format="JPEG", quality=97, subsampling=0)
            artifacts.append({
                "file": relative(overview), "sha256": digest(overview), "role": "native-size-jpeg-overview",
                "view": name, "sourceFile": relative(path), "sourceSha256": actual_hash,
                "width": width, "height": height, "jpegQuality": 97, "subsampling": 0,
                "resized": False, "lossless": False,
            })
            boxes = {
                "tl": (0, 0, width // 2, height // 2),
                "tr": (width // 2, 0, width, height // 2),
                "bl": (0, height // 2, width // 2, height),
                "br": (width // 2, height // 2, width, height),
            }
            for quadrant, box in boxes.items():
                crop_path = EVIDENCE / f"{name}-{quadrant}.png"
                crop = original.crop(box)
                crop.save(crop_path, format="PNG")
                with Image.open(crop_path) as saved:
                    saved.load()
                    assert saved.mode == original.mode
                    assert saved.tobytes() == crop.tobytes()
                artifacts.append({
                    "file": relative(crop_path), "sha256": digest(crop_path), "role": "lossless-native-pixel-quadrant",
                    "view": name, "quadrant": quadrant, "sourceFile": relative(path), "sourceSha256": actual_hash,
                    "width": crop.width, "height": crop.height, "cropBox": list(box),
                    "resized": False, "lossless": True, "pixelEqualityVerified": True,
                })
    frozen = {
        "expectedRevision": packet["revision"], "roundId": packet["roundId"],
        "checker": "materials-blind-a5", "policyHash": packet["policyHash"],
        "criteria": packet["criteria"], "evidence": packet["evidence"],
        "sourcePacket": relative(PACKET_PATH), "sourcePacketSha256": digest(PACKET_PATH),
        "canonicalSpecification": relative(CANON_PATH), "canonicalSpecificationSha256": CANON_HASH,
        "identityQualification": "Policy hash copied exactly from supplied packet; unprovided policy budget fields not inferred.",
    }
    (OUT / "frozen-criteria.json").write_text(json.dumps(frozen, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (OUT / "evidence-hashes.json").write_text(json.dumps({
        "pillowVersion": pillow_version, "artifacts": artifacts,
        "qualification": "Only byte hashes, dimensions and crop pixel equality are script-verified; no tool-event provenance claim.",
    }, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"pillowVersion": pillow_version, "originals": [
        a for a in artifacts if a["role"].endswith("original")
    ], "derivativeCount": 20, "canonHashVerified": True}, indent=2))


if __name__ == "__main__":
    main()
