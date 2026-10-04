import hashlib
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).parent


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


prepared = json.loads((ROOT / "prepared-evidence.json").read_text(encoding="utf-8"))
cropped = json.loads((ROOT / "crop-evidence.json").read_text(encoding="utf-8"))
record = json.loads((ROOT / "inspection-record.json").read_text(encoding="utf-8"))
review = json.loads((ROOT / "review.json").read_text(encoding="utf-8"))
packet = json.loads(Path(prepared["packet"]["file"]).read_text(encoding="utf-8"))
assert set(review) == {"expectedRevision", "roundId", "reviews"}
assert review["expectedRevision"] == packet["revision"] == 154
assert review["roundId"] == packet["roundId"]
assert len(review["reviews"]) == len(packet["images"]) == 5
expected_checks = {criterion["id"] for criterion in packet["criteria"]}
all_ids = []
counts = {status: 0 for status in ("pass", "fail", "blocked")}
policy_ids = {item["id"] for item in packet["evidence"]}
for actual, original in zip(review["reviews"], packet["images"]):
    assert set(actual) == {"imageId", "attemptId", "imageHash", "checker", "results", "evidence"}
    assert all(actual[field] == original[field] for field in ("imageId", "attemptId", "imageHash"))
    assert actual["checker"] == record["checker"]
    assert len(actual["results"]) == 8
    assert {item["checkId"] for item in actual["results"]} == expected_checks
    evidence_ids = {item["id"] for item in actual["evidence"]}
    assert not evidence_ids & (policy_ids | {"generated-image"})
    all_ids.extend(evidence_ids)
    for evidence in actual["evidence"]:
        assert Path(evidence["locator"]).is_file()
    for result in actual["results"]:
        assert set(result) == {"checkId", "status", "observation", "evidenceIds"}
        assert result["status"] in counts
        assert result["observation"] and result["evidenceIds"]
        assert set(result["evidenceIds"]) <= evidence_ids | policy_ids
        counts[result["status"]] += 1
assert len(all_ids) == len(set(all_ids))
assert counts == {"pass": 33, "fail": 7, "blocked": 0}

successful = {}
for batch in record["successfulImageToolCalls"]["batches"]:
    for filename in batch["files"]:
        successful[filename] = {
            "tool": "functions.view",
            "batch": batch["batch"],
            "outcome": "Viewed image file successfully.",
        }
assert len(successful) == 29
for original in prepared["originals"]:
    assert sha(original["file"]) == original["actualSha256"]
for overview in prepared["overviews"]:
    assert sha(overview["file"]) == overview["sha256"]
    overview["imageToolInspection"] = successful[Path(overview["file"]).name]
for evidence in prepared["policyFiles"]:
    assert sha(evidence["locator"]) == evidence["actualSha256"]
    if evidence["kind"] == "image":
        with Image.open(evidence["locator"]) as image:
            evidence["actualDimensions"] = [image.width, image.height]
        evidence["imageToolInspection"] = successful[Path(evidence["locator"]).name]
    else:
        evidence["textInspection"] = {"tool": "functions.powershell", "outcome": "Read supplied sources.json successfully; provenance and limitations inspected."}

sheet_by_crop = {}
for sheet in cropped["sheets"]:
    assert sha(sheet["file"]) == sheet["sha256"]
    sheet["imageToolInspection"] = successful[Path(sheet["file"]).name]
    for placement in sheet["pastedAt"]:
        sheet_by_crop[placement["cropId"]] = {
            "sheetId": sheet["id"], "sheetFile": sheet["file"],
            "x": placement["x"], "y": placement["y"],
            "imageToolInspection": sheet["imageToolInspection"],
        }
for crop in cropped["crops"]:
    assert sha(crop["file"]) == crop["sha256"]
    with Image.open(crop["source"]) as source, Image.open(crop["file"]) as derivative:
        native = source.crop(crop["rectangleXYXY"])
        assert native.size == derivative.size
        assert native.tobytes() == derivative.tobytes()
        assert hashlib.sha256(derivative.tobytes()).hexdigest() == crop["pixelSha256"]
    crop["nativePixelIdentityVerified"] = True
    if Path(crop["file"]).name in successful:
        crop["imageToolInspection"] = successful[Path(crop["file"]).name]
    else:
        crop["inspectedWithinSheet"] = sheet_by_crop[crop["id"]]

artifact_hashes = [
    {"file": str(ROOT / filename), "sha256": sha(ROOT / filename)}
    for filename in (
        "review.json", "inspection-record.json", "prepared-evidence.json",
        "crop-evidence.json", "prepare_inspection.py", "make_crops.py", "finalize_manifest.py",
    )
]
output = {
    **record,
    "packet": prepared["packet"],
    "packetDeclaredPolicyHash": packet["policyHash"],
    "originals": prepared["originals"],
    "policyFiles": prepared["policyFiles"],
    "derivativeOverviews": prepared["overviews"],
    "nativeCrops": cropped["crops"],
    "inspectedSheets": cropped["sheets"],
    "reportAndPreparationFileHashes": artifact_hashes,
    "validation": {
        "reviewSchema": "exact requested top-level/review/result keys verified",
        "identity": "all five exact packet imageId/attemptId/imageHash triples preserved",
        "evidenceIds": "unique added IDs; all cited IDs locally defined or supplied policy IDs; generated-image not redeclared",
        "criterionCoverage": "eight exact frozen criterion IDs per image; no extra score/verdict/approval",
        "originalIntegrity": "all original/packet policy file hashes verified against supplied values",
        "nativeCropIntegrity": "all 61 crop pixels compared byte-for-byte with exact original rectangles; dimensions unchanged",
        "counts": counts,
    },
}
with (ROOT / "inspected-evidence.json").open("x", encoding="utf-8") as handle:
    json.dump(output, handle, ensure_ascii=False, indent=2)
print(json.dumps({
    "report": str(ROOT / "review.json"),
    "manifest": str(ROOT / "inspected-evidence.json"),
    "results": counts, "successfulImageToolCalls": len(successful),
    "nativeCropsVerified": len(cropped["crops"]),
    "reportSha256": sha(ROOT / "review.json"),
    "manifestSha256": sha(ROOT / "inspected-evidence.json"),
}, indent=2))
