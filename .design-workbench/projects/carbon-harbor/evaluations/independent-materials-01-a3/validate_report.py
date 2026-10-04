import hashlib
import json
from collections import Counter
from pathlib import Path

from PIL import Image, ImageChops

ROOT = Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor")
OUT = ROOT / "evaluations" / "independent-materials-01-a3"
PACKET = ROOT / "evaluations" / "blind-packets" / "materials-01-a3-blind.json"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


packet = json.loads(PACKET.read_text(encoding="utf-8"))
report_path = OUT / "review.json"
report = json.loads(report_path.read_text(encoding="utf-8"))
manifest_path = OUT / "inspected-evidence.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
assert set(report) == {"expectedRevision", "roundId", "reviews"}
assert report["expectedRevision"] == packet["revision"] == 212
assert report["roundId"] == packet["roundId"]
assert len(report["reviews"]) == len(packet["images"]) == 5
criteria = packet["criteria"]
known_checks = {c["id"] for c in criteria}
assert len(known_checks) == 8
assert len({r["imageId"] for r in report["reviews"]}) == 5
artifact_map = {a["file"]: a for a in manifest["artifacts"]}
assert len(artifact_map) == len(manifest["artifacts"])
for artifact in manifest["artifacts"]:
    path = Path(artifact["file"])
    assert path.is_relative_to(ROOT)
    assert digest(path) == artifact["sha256"], path
    if "derivedFrom" in artifact:
        assert Path(artifact["derivedFrom"]).is_relative_to(ROOT)
        assert artifact["derivedFrom"] in artifact_map
viewed = {call["file"] for call in manifest["successfulImageCalls"]}
assert len(viewed) == len(manifest["successfulImageCalls"]) == 30
for call in manifest["successfulImageCalls"]:
    assert call["file"] in artifact_map
    assert call["tool"] == "functions.view" and call["status"] == "success"
    assert artifact_map[call["file"]]["kind"] == "image"
sources = {source["label"]: source for source in manifest["originalSources"]}
assert len(sources) == 6
quadrants = {
    "tl": (0, 0, 1920, 1080), "tr": (1920, 0, 3840, 1080),
    "bl": (0, 1080, 1920, 2160), "br": (1920, 1080, 3840, 2160),
}
for label, source in sources.items():
    path = Path(source["file"])
    assert path.is_relative_to(ROOT)
    assert digest(path) == source["sha256"]
    with Image.open(path) as original:
        assert original.size == (source["width"], source["height"]) == (3840, 2160)
        assert original.format == source["format"] == "PNG"
        assert str(path) not in viewed
        with Image.open(OUT / f"{label}-overview.jpg") as overview:
            assert overview.size == (3840, 2160)
        assert str(OUT / f"{label}-overview.jpg") in viewed
        for quadrant, box in quadrants.items():
            crop_path = OUT / f"{label}-{quadrant}.png"
            assert str(crop_path) in viewed
            with Image.open(crop_path) as crop:
                assert crop.size == (1920, 1080) and crop.format == "PNG"
                assert ImageChops.difference(original.crop(box), crop).getbbox() is None
canon = packet["blindSpecificationEvidence"]
assert canon["sha256"] == "de5f40b5f814b885eb765081ac63380fe33a11bf78b6edcd89c2fca7b6aa8aab"
assert digest(Path(canon["locator"])) == canon["sha256"]
counts = Counter()
by_view = []
declaration_fields = {"id", "kind", "locator", "description", "sha256"}
for i, (review, binding) in enumerate(zip(report["reviews"], packet["images"]), 1):
    assert set(review) == {"imageId", "attemptId", "imageHash", "checker", "results", "evidence"}
    for key in ("imageId", "attemptId", "imageHash"):
        assert review[key] == binding[key]
    assert digest(Path(binding["file"])) == binding["imageHash"]
    assert review["checker"] == "materials-blind-a3"
    assert len(review["results"]) == 8
    assert {r["checkId"] for r in review["results"]} == known_checks
    evidence = {e["id"]: e for e in review["evidence"]}
    assert len(evidence) == len(review["evidence"])
    assert "generated-image" not in evidence
    assert "canonical-specification-177" not in evidence
    assert canon["id"] in evidence
    assert evidence[canon["id"]]["locator"] == canon["locator"]
    assert evidence[canon["id"]]["sha256"] == canon["sha256"]
    for declaration in evidence.values():
        assert set(declaration).issubset(declaration_fields)
        assert {"id", "kind", "locator", "description"}.issubset(declaration)
        assert declaration["kind"] in {"image", "document", "web"}
        path = Path(declaration["locator"])
        assert path.is_relative_to(ROOT)
        assert declaration["locator"] in artifact_map
        assert digest(path) == declaration["sha256"]
        if declaration["kind"] == "image":
            assert str(path) in viewed
    for result in review["results"]:
        assert set(result) == {"checkId", "status", "observation", "evidenceIds"}
        assert result["status"] in {"pass", "fail", "blocked"}
        assert result["observation"]
        refs = result["evidenceIds"]
        assert 1 <= len(refs) <= 32 and len(refs) == len(set(refs))
        assert set(refs).issubset(set(evidence) | {"generated-image"})
        assert canon["id"] in refs
        counts[result["status"]] += 1
    by_view.append({
        "view": i, "title": binding["title"], "imageId": review["imageId"],
        "pass": sum(r["status"] == "pass" for r in review["results"]),
        "failIds": [r["checkId"] for r in review["results"] if r["status"] == "fail"],
        "blockedIds": [r["checkId"] for r in review["results"] if r["status"] == "blocked"],
    })
assert sum(counts.values()) == 40
raw_path = OUT / "review.raw.json"
if raw_path.exists():
    assert raw_path.read_bytes() == report_path.read_bytes(), "Raw report must remain unchanged."
else:
    raw_path.write_bytes(report_path.read_bytes())
frozen_path = OUT / "frozen-criteria.json"
frozen_path.write_text(json.dumps(criteria, indent=2) + "\n", encoding="utf-8")
assert json.loads(frozen_path.read_text(encoding="utf-8")) == packet["criteria"]
for path, purpose in [
    (report_path, "Manual independent review; exact import shape, not recorded in workbench."),
    (raw_path, "Byte-identical preserved raw independent report."),
    (frozen_path, "All eight original frozen criterion objects copied unchanged from score-free packet."),
]:
    entry = {"file": str(path), "sha256": digest(path), "kind": "document", "purpose": purpose}
    existing = artifact_map.get(str(path))
    if existing:
        assert existing == entry
    else:
        manifest["artifacts"].append(entry)
manifest["limitations"].extend([
    "Exactly five candidates reviewed once; the selected reference was inspected for comparison, not separately judged or approved.",
    "All 30 overview/quadrant paths listed in successfulImageCalls correspond to actual successful functions.view image payloads in this review session. This script checks local identities, not tool-event provenance; the parent can audit the tool events.",
    "The view service may scale displayed overviews; text judgments use the lossless native-pixel quadrant files. No image was upscaled or repaired.",
    "No external legal/geographic research, generation calls, judgment recording, implementation changes, rating/approval edits or commits were performed.",
    "The canon is a design proposal and synthetic-fixture authority for this review, not an accredited verifier report or legal certification."
])
manifest["limitations"] = list(dict.fromkeys(manifest["limitations"]))
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
summary = {
    "inspection": "one independent blind reference-quality inspection",
    "criteriaResults": 40, "totals": {k: counts[k] for k in ("pass", "fail", "blocked")},
    "byView": by_view, "successfulImagePayloads": 30,
    "verifiedOriginals": 6, "verifiedNativeLosslessQuadrants": 24,
    "canonSha256": canon["sha256"],
    "reviewSha256": digest(report_path),
    "rawReportSha256": digest(raw_path),
    "frozenCriteriaSha256": digest(frozen_path),
    "inspectedEvidenceSha256": digest(manifest_path),
    "validation": {
        "exactTopLevelShape": True, "fiveExactImageBindings": True,
        "fortyDistinctImageCriterionObservations": True,
        "eightUnchangedFrozenCriteria": True, "perReviewEvidenceNamespaces": True,
        "allCitedAndSourceHashesVerified": True,
        "allDeclaredImageEvidenceHasSuccessfulPayload": True,
        "nativeQuadrantsPixelEqualToSources": True,
        "originalPngsNotClaimedDirectlyViewed": True,
        "rawReportPreserved": True,
    },
    "limitations": manifest["limitations"],
}
(OUT / "validation.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
print(json.dumps(summary, indent=2))
