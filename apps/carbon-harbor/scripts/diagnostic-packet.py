"""Label retained diagnostic pixels without giving the critic variant identities."""
import argparse
import hashlib
import json
import secrets
import shutil
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
parser.add_argument("--diagnostic", type=Path, required=True)
parser.add_argument("--output", type=Path, required=True)
parser.add_argument("--reference", type=Path, action="append", default=[])
parser.add_argument("--profile", choices=["industrial-lighting", "industrial-kit", "atlas-detail", "site-hierarchy", "hierarchy-assemblies", "port-compositions"])
parser.add_argument("--focus", choices=["regional-identity", "surface-hierarchy", "clarity"])
args = parser.parse_args()
report = json.loads(args.diagnostic.read_text())
profile = args.profile or report.get("profile")
if profile not in ["industrial-lighting", "industrial-kit", "atlas-detail", "site-hierarchy", "hierarchy-assemblies", "port-compositions"] or len(report["variants"]) != 2:
    raise ValueError("Expected a complete trusted asset comparison")
if "profile" in report and profile != report["profile"]:
    raise ValueError("Explicit profile conflicts with diagnostic")
if args.focus == "regional-identity" and profile != "hierarchy-assemblies":
    raise ValueError("Regional identity focus requires the complete hierarchy assembly diagnostic")
if args.focus in ["surface-hierarchy", "clarity"] and profile != "port-compositions":
    raise ValueError("Surface hierarchy focus requires the complete port composition diagnostic")
records = lambda variant: variant["frames" if profile == "atlas-detail" else "captures"]
port_profile = profile == "port-compositions"
clarity_focus = args.focus == "clarity"
surface_focus = args.focus == "surface-hierarchy" or clarity_focus
clarity = None
digest = lambda data: hashlib.sha256(data).hexdigest()
if port_profile:
    if len(args.reference) != 2 or len(set(p.resolve() for p in args.reference)) != 2:
        raise ValueError("Port composition packet requires exactly two distinct retained intent anchors")
    contract_bytes = (args.diagnostic.parent / "frozen-contract.json").read_bytes()
    contract = json.loads(contract_bytes)
    plan = report["portCompositionPlan"]
    if contract.get("schemaVersion") != 1 or contract.get("profile") != "port-compositions":
        raise ValueError("Expected the parent-frozen port composition contract schema")
    if digest(contract_bytes) != report["contractSha256"] or contract["plan"] != plan:
        raise ValueError("Changed frozen port composition contract")
    if digest((args.diagnostic.parent / "adapter.mjs").read_bytes()) != report["adapterSha256"]:
        raise ValueError("Changed retained diagnostic adapter")
    if contract["adapterSha256"] != report["adapterSha256"] or contract["nativeInspectorCameras"] != report["nativeInspectorCameras"]:
        raise ValueError("Changed adapter or native camera binding")
    if contract.get("browserMode", "headless") != report.get("browserMode", "headless"):
        raise ValueError("Changed frozen browser mode")
    if (contract.get("browserLifecycle") != "fresh-browser-per-phase"
            or report.get("browserLifecycle") != contract["browserLifecycle"]):
        raise ValueError("Changed frozen browser lifecycle")
    if digest(Path(__file__).read_bytes()) != contract["packetAdapterSha256"]:
        raise ValueError("Packet adapter differs from parent-frozen bytes")
    if [{"path": str(reference.resolve()), "sha256": digest(reference.read_bytes())} for reference in args.reference] != contract["intentAnchors"]:
        raise ValueError("Intent anchors differ from the parent-frozen retained references")
    if len({entry["sha256"] for entry in contract["intentAnchors"]}) != 2:
        raise ValueError("Two distinct retained intent images required")
    ports = ["sines", "barcelona", "tangier", "odesa", "ain-sokhna"]
    if ([view["portId"] for view in plan["components"]] != ["port-" + port for port in ports]
            or [view["selectedId"] for view in plan["native"]] != ["port-" + port for port in ports]
            or plan["componentPrerolls"] != 2 or plan["applicationPrerolls"] != 2
            or plan["viewport"] != {"width": 1920, "height": 1080, "dpr": 2}
            or plan["version"] != "port-compositions-v2"
            or plan["packetContextIds"] != ["presentation-evidence-journey", "world-approved-overview"]
            or plan["packet"] != {"components": 10, "nativeCrops": 10, "nativeContexts": 4, "intentAnchors": 2, "total": 26}):
        raise ValueError("Incomplete or changed five-port plan")
    if [view["id"] for view in plan["context"]] != [
            "world-reverse-installation", "presentation-evidence-journey", "world-approved-overview", "world-port-angle"]:
        raise ValueError("Missing regional/Story guard context")
    if surface_focus:
        surface_plan = plan.get("surfacePacket")
        if (not surface_plan or surface_plan.get("focus") != "surface-hierarchy"
                or surface_plan.get("contextIds") != [
                    "presentation-evidence-journey", "world-approved-overview", "world-reverse-installation", "world-port-angle"]
                or surface_plan.get("nativeContexts") != 8 or surface_plan.get("intentAnchors") != 2
                or surface_plan.get("total") != 10 or not surface_plan.get("meaningfulImprovement")):
            raise ValueError("Surface hierarchy selection was not prospectively frozen")
    if clarity_focus:
        clarity = contract.get("clarityReview")
        if (not clarity or clarity.get("id") not in ["water", "terrain", "objects", "integrated", "construction"]
                or report.get("clarityReview") != clarity):
            raise ValueError("Clarity selection was not prospectively frozen")
        all_contexts = surface_plan["contextIds"]
        wanted_ports = ["port-tangier", "port-ain-sokhna"] if clarity["id"] in ["objects", "integrated", "construction"] else []
        if (clarity.get("contextIds") != ([] if clarity["id"] == "objects" else all_contexts)
                or clarity.get("portIds") != wanted_ports
                or clarity.get("components") != (clarity["id"] in ["objects", "construction"])
                or not clarity.get("criterion")):
            raise ValueError("Incomplete clarity selection")
        wanted_neutral = ["neutral-landform-port-ain-sokhna", "neutral-landform-port-sines"] if clarity["id"] == "terrain" else []
        if [view["id"] for view in clarity.get("neutral", [])] != wanted_neutral:
            raise ValueError("Incomplete neutral shape plan")
    if report["status"] not in ["PASS", "FAIL"] or not report.get("portCompositionGuardsComplete"):
        raise ValueError("Incomplete port composition diagnostic")
    if {variant["id"] for variant in report["variants"]} != {"control", "candidate"}:
        raise ValueError("Expected complete control and candidate")
    if len({variant.get("browserVersion") for variant in report["variants"]}) != 1:
        raise ValueError("Changed paired browser version")
    expected = {view["id"] + suffix + ".png" for view in plan["components"] + plan["context"] + plan["native"]
                for suffix in ["-preroll-0", "-preroll-1", "", "-repeat"]}
    for variant in report["variants"]:
        captures = records(variant)
        if (variant.get("componentCleanup") != {"contextClosed": True, "browserClosed": True}
                or not variant.get("browserVersion")
                or variant.get("applicationBrowserVersion") != variant["browserVersion"]):
            raise ValueError("Unverified component browser cleanup or changed application browser")
        if (len(captures) != len(expected) or {capture["file"] for capture in captures} != expected
                or variant.get("errors") != [] or variant.get("operationError") or not variant.get("cleanupComplete")):
            raise ValueError("Incomplete captures, errors or unverified cleanup")
        if variant["files"] != contract[variant["id"] + "Files"]:
            raise ValueError("Changed frozen artifact identity")
        for capture in captures:
            source = args.diagnostic.parent / variant["id"] / capture["file"]
            if digest(source.read_bytes()) != capture["sha256"]:
                raise ValueError(f"Changed retained capture: {source}")
            with Image.open(source) as original:
                if list(original.size) != [capture["width"], capture["height"]] or digest(original.tobytes()) != capture["pixelSha256"]:
                    raise ValueError(f"Changed retained pixel evidence: {source}")
            view = next(view for view in plan["components"] + plan["context"] + plan["native"]
                        if capture["file"] in [view["id"] + suffix + ".png" for suffix in ["-preroll-0", "-preroll-1", "", "-repeat"]])
            if bool(capture.get("diagnosticPreroll")) != ("-preroll-" in capture["file"]):
                raise ValueError("Changed pre-roll identity")
            if view in plan["components"]:
                if capture["camera"] != view or capture["time"] != 0 or [capture["width"], capture["height"]] != [1600, 1000]:
                    raise ValueError("Changed complete-port camera")
            else:
                if (capture["frame"] != {key: view[key] for key in ["scenarioId", "selectedId", "time", "camera"]}
                        or capture["atlasCamera"] != view["camera"] or capture["viewport"] != plan["viewport"]
                        or [capture["width"], capture["height"]] != [3840, 2160]):
                    raise ValueError("Changed application camera/selection/viewport")
            if view in plan["native"]:
                native = capture["nativeInspector"]
                rect = native["canvasRect"]
                if (view["crop"] != [3112, 168, 3808, 1904] or native["crop"] != view["crop"]
                        or native["selector"] != view["selector"] or native["selectedId"] != view["selectedId"]
                        or native["canvasPixels"] != [574, 360] or native["dpr"] != 2
                        or not native["visible"] or native["scrollTop"] != 0
                        or [rect[2] - rect[0], rect[3] - rect[1]] != [574, 360]
                        or not (3112 <= rect[0] < rect[2] <= 3808 and 168 <= rect[1] < rect[3] <= 1904)
                        or native["camera"] != report["nativeInspectorCameras"][view["selectedId"]]
                        or native["camera"] not in capture["cameras"]):
                    raise ValueError("Native crop is not the unchanged application inspector viewport")
            if capture["file"].endswith("-repeat.png"):
                first = next(item for item in captures if item["file"] == view["id"] + ".png")
                for key in ["camera", "frame", "cameras", "atlasCamera", "nativeInspector"]:
                    if capture.get(key) != first.get(key):
                        raise ValueError("Exact repeat metadata changed")
        if clarity_focus and clarity["neutral"]:
            supplementary = variant.get("supplementCaptures", [])
            expected_extra = {view["id"] + suffix + ".png" for view in clarity["neutral"]
                              for suffix in ["-preroll-0", "-preroll-1", "", "-repeat"]}
            if len(supplementary) != len(expected_extra) or {c["file"] for c in supplementary} != expected_extra:
                raise ValueError("Missing neutral shape evidence")
            for capture in supplementary:
                view = next(v for v in clarity["neutral"] if capture["file"] in [
                    v["id"] + suffix + ".png" for suffix in ["-preroll-0", "-preroll-1", "", "-repeat"]])
                if capture["camera"] != view or capture["time"] != 0 or [capture["width"], capture["height"]] != view["viewport"]:
                    raise ValueError("Neutral shape camera changed")
                source = args.diagnostic.parent / variant["id"] / capture["file"]
                if digest(source.read_bytes()) != capture["sha256"]:
                    raise ValueError("Changed neutral shape bytes")
                with Image.open(source) as original:
                    if list(original.size) != view["viewport"] or digest(original.tobytes()) != capture["pixelSha256"]:
                        raise ValueError("Changed neutral shape pixels")
                if capture["file"].endswith("-repeat.png"):
                    first = next(c for c in supplementary if c["file"] == view["id"] + ".png")
                    if first["pixelSha256"] != capture["pixelSha256"]:
                        raise ValueError("Neutral shape repeat failed")
    for view in plan["native"]:
        pair = [next(capture for capture in records(variant) if capture["file"] == view["id"] + ".png")
                for variant in report["variants"]]
        if pair[0]["nativeInspector"] != pair[1]["nativeInspector"]:
            raise ValueError("Native application crop/camera/layout differs between variants")
args.output.mkdir()
blind = args.output / "blind"
blind.mkdir()
font = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 22)
mapping = []


def add(name, source, expected_hash, crop=None, size=None, provenance=None):
    if port_profile and provenance and provenance["surface"] == "native-application-context" and (crop is not None or size is not None):
        raise ValueError("Full native context must never be cropped or scaled")
    if digest(source.read_bytes()) != expected_hash:
        raise ValueError(f"Changed source image: {source}")
    with Image.open(source) as original:
        if port_profile:
            if original.mode not in ["RGB", "RGBA"]:
                raise ValueError("Native labeling requires original RGB/RGBA pixels")
        else:
            original = original.convert("RGB")
        if crop and not (0 <= crop[0] < crop[2] <= original.width and 0 <= crop[1] < crop[3] <= original.height):
            raise ValueError("Crop outside original image")
        content = original.crop(crop) if crop else original.copy()
        if size:
            content = content.resize(size, Image.Resampling.LANCZOS)
        labelled = Image.new(content.mode, (content.width, content.height + 36), "#071c29")
        labelled.paste(content, (0, 36))
        ImageDraw.Draw(labelled).text((12, 5), name, fill="white", font=font)
        assert ImageChops.difference(content, labelled.crop((0, 36, labelled.width, labelled.height))).getbbox() is None
        if port_profile and content.tobytes() != labelled.crop((0, 36, labelled.width, labelled.height)).tobytes():
            raise ValueError("Label changed original content pixels")
        target = blind / name
        labelled.save(target)
        mapping.append({
            "file": name, "source": str(source), "sourceSha256": expected_hash,
            "sha256": digest(target.read_bytes()), "originalSize": list(original.size),
            "size": list(labelled.size), "crop": crop, "native": size is None,
            "paddingTop": 36, "contentPixelsUnchangedByLabelling": True,
        })
        if port_profile:
            if crop and size:
                raise ValueError("Native crop must never be scaled")
            mapping[-1].update({
                "pixelMode": original.mode, "originalPixelSha256": digest(original.tobytes()),
                "contentPixelSha256": digest(content.tobytes()),
                "transform": {"sourceRect": list(crop or [0, 0, original.width, original.height]),
                              "scale": [content.width / ((crop[2] - crop[0]) if crop else original.width),
                                        content.height / ((crop[3] - crop[1]) if crop else original.height)],
                              "destinationRect": [0, 36, content.width, content.height + 36]},
                "provenance": provenance,
            })
            if crop or name.startswith("intent-") or (provenance and provenance["surface"] == "native-application-context"):
                retained = args.output / "originals" / name
                retained.parent.mkdir(exist_ok=True)
                shutil.copyfile(source, retained)
                if digest(retained.read_bytes()) != expected_hash:
                    raise ValueError("Retained original copy changed")
                mapping[-1]["retainedOriginal"] = str(retained)


variants = report["variants"].copy()
secrets.SystemRandom().shuffle(variants)
camera_comparisons = {}
repeat_failures = []
for label, variant in zip(["A", "B"], variants):
    captures = {capture["file"]: capture for capture in records(variant)}
    for name, capture in captures.items():
        if name.endswith("-repeat.png") or capture.get("diagnosticPreroll"):
            continue
        repeated = captures.get(name.removesuffix(".png") + "-repeat.png")
        if repeated is None:
            raise ValueError(f"Missing repeat evidence for {label}/{name}")
        if capture["pixelSha256"] != repeated["pixelSha256"]:
            repeat_failures.append(f"{label}/{name}")
        camera = {"atlas": capture["camera"], "miniatures": capture["miniatureCameras"]} if profile == "atlas-detail" else (
            {"atlas": capture.get("atlasCamera"), "miniatures": capture["cameras"]} if "cameras" in capture else None)
        if camera is not None:
            camera_comparisons.setdefault(name, []).append(camera)
if not camera_comparisons or any(len(pair) != 2 for pair in camera_comparisons.values()):
    raise ValueError("Incomplete application camera comparison")
changed_cameras = [name for name, pair in camera_comparisons.items() if pair[0] != pair[1]]
if port_profile and (changed_cameras or (repeat_failures and report["status"] != "FAIL")):
    raise ValueError("Changed matched cameras or unreported exact repeat failures")
technical_qualifications = [
    "Browser mode: " + report.get("browserMode", "headless") + ". Both variants use the same recorded mode; cross-mode pixel equality is not claimed.",
    ("Application camera metadata differs between variants for: " + ", ".join(changed_cameras)
     + ". Those application frames are not controlled camera comparisons."
     if changed_cameras else
     "Recorded application camera metadata is equal between variants."),
    ("Exact pixel repeat failures: " + ", ".join(repeat_failures)
     + ". Other recorded pairs pass. Visual preference cannot waive repeat failures."
     if repeat_failures else
     "All recorded exact pixel repeat pairs pass for this diagnostic; this does not establish other integration gates."),
    f"Diagnostic status is {report['status']}. No scene/lighting equality or motion quality is inferred from stills.",
]
if port_profile:
    technical_qualifications.append(
        "Browser lifecycle: fresh-browser-per-phase. Each component browser was closed before a fresh application browser; versions and modes match. Earlier reused-browser failures remain separate evidence."
    )
for label, variant in zip(["A", "B"], variants):
    if variant.get("inheritedFrom"):
        technical_qualifications.append(
            f"{label} uses untouched earlier images, not fresh captures: "
            + variant["inheritedFrom"]["qualification"]
        )
for label, variant in zip(["A", "B"], variants):
    selections = [
        ("apron-fixture-front", None, None), ("road-fixture-reverse", None, None),
        ("presentation-evidence-journey", None, (1920, 1080)),
        ("presentation-evidence-journey", (2060, 650, 3600, 1810), None),
        ("world-reverse-installation", None, (1920, 1080)),
    ]
    if profile == "industrial-kit":
        selections += [("office-assembly", None, None), ("warehouse-assembly", None, None)]
    if profile == "atlas-detail":
        selections = [
            ("world-port-angle", None, (1920, 1080)),
            ("world-port-angle", (1030, 780, 2100, 1510), None),
        ]
    if profile in ["site-hierarchy", "hierarchy-assemblies"]:
        selections = [
            ("tangier-buildings", None, None), ("barcelona-buildings", None, None),
            ("cargo-assembly", None, None), ("storage-assembly", None, None),
            ("world-port-angle", None, (1920, 1080)),
            ("world-port-angle", (850, 300, 2650, 1800), None),
            ("presentation-evidence-journey", (2060, 300, 3800, 1810), None),
        ]
        if profile == "hierarchy-assemblies":
            selections += [("quay-assembly", None, None), ("district-assembly", None, None)]
    if port_profile:
        selections = [(view["id"], None, None) for view in plan["components"]]
        selections += [(view["id"], view["crop"], None) for view in plan["native"]]
        selections += [(name, None, None) for name in plan["packetContextIds"]]
        if surface_focus:
            selections = [(name, None, None) for name in surface_plan["contextIds"]]
        if clarity_focus:
            selections = [(view["id"], None, None) for view in clarity["neutral"]]
            selections += [(name, None, None) for name in clarity["contextIds"]]
            selections += [(view["id"], view["crop"], None) for view in plan["native"] if view["selectedId"] in clarity["portIds"]]
            if clarity["components"]:
                selections += [(view["id"], None, None) for view in plan["components"] if view["portId"] in clarity["portIds"]]
    if args.focus == "regional-identity":
        selections = [
            ("tangier-buildings", None, None),
            ("world-port-angle", None, (1920, 1080)),
            ("world-port-angle", (850, 300, 2650, 1800), None),
        ]
    for name, crop, size in selections:
        record = next(c for c in records(variant) + variant.get("supplementCaptures", []) if c["file"] == name + ".png")
        source = args.diagnostic.parent / variant["id"] / record["file"]
        full_native_context = port_profile and name in (
            surface_plan["contextIds"] if surface_focus else plan["packetContextIds"])
        provenance = ({"surface": "neutral-geometry-diagnostic" if name.startswith("neutral-landform-") else "native-application-context" if full_native_context else "native-application-inspector" if crop else "magnified-complete-port",
                       "frame": record.get("frame"), "camera": record.get("camera"),
                       "nativeInspector": record.get("nativeInspector"), "nativeUseScale": bool(crop) or full_native_context}
                      if port_profile else None)
        add(f"{label}-{name}{'-native' if crop else ''}.png", source, record["sha256"], crop, size, provenance)
for index, reference in enumerate(args.reference):
    add(f"intent-{index + 1}.png", reference, digest(reference.read_bytes()), size=None if surface_focus else (1920, 1080))
(args.output / "mapping.json").write_text(json.dumps(mapping, indent=2) + "\n")
(args.output / "variant-mapping.json").write_text(json.dumps(dict(zip(["A", "B"], [v["id"] for v in variants])), indent=2) + "\n")
packet = {
    "scope": "Independent map-scale port craft diagnosis, NOT whole-scene acceptance" if profile == "atlas-detail" else "Independent industrial asset-family readiness diagnosis, NOT whole-scene acceptance",
    "files": [entry["file"] for entry in mapping],
    "qualifications": [
        "Read visible filename labels in external top padding, never infer variant from tool order.",
        "Atlas views use the same recorded camera; native crops are unscaled excerpts, not magnifications." if profile == "atlas-detail" else "Component views use matched fixed camera and production lighting and are deliberately magnified.",
        "Full application views downsampled for composition; -native crops retain original pixels at intended use scale.",
        *technical_qualifications,
        "Intent images express approved premium industrial miniature art direction, not surveyed geometry or literal lamp reconstruction.",
        "Declare comparisonBasis explicitly. The improvement/regression booleans describe subjectVariant relative to referenceVariant, not inferred artifact chronology. Normally use the preferred variant as subject; for a tie choose and state a direction.",
    ],
    "question": "Which variant gives useful believable industrial assets (lights, and facade/rooftop fittings where shown): supported shape, manufactured construction, grounded contact, restraint and readable material separation? Inspect both magnified views and native app crop. Penalize box-like lumps, oversized fittings, unresolved joints, clutter and changes visible only in magnification. Small assets alone need not transform the whole screen. Assess useful local craft at actual size and any scene regression separately; tie/not-ready is valid.",
    "outputSchema": {
        "status": "REVIEWED or BLOCKED", "inspectedFiles": [], "missingFiles": [],
        "preferred": "A or B or tie", "assetReadiness": "qualified-local-candidate or needs-repair or neither",
        "comparisonBasis": {"subjectVariant": "A or B", "referenceVariant": "the other variant"},
        "useScaleImprovement": False, "materialVisualRegression": False,
        "confidence": "low or medium or high", "perFrameFindings": [{"ids": [], "finding": ""}],
        "remainingAssetGaps": [], "broaderSceneGaps": [], "verdict": "",
        "notSceneOrMotionOrHumanApproval": True,
    },
}
if profile == "atlas-detail":
    packet["question"] = (
        "Compare the actual map ports, not the large inspector preview: which variant has more believable, "
        "readable industrial construction at native map scale without distracting clutter or material regressions? "
        "Use whole-page composition and unchanged-pixel native crop together. A restrained but useful local gain can "
        "qualify; more tiny marks alone cannot. Assess geography/terrain and broader style gaps separately from the "
        "port asset change. Do not infer motion quality from stills. Give a tie or needs-repair if improvement is not "
        "defensible at the supplied scale. Use the supplied outputSchema; per-frame findings must cite visible IDs."
    )
if profile in ["site-hierarchy", "hierarchy-assemblies"]:
    packet["scope"] = "Independent site assembly and layered terrain diagnosis, NOT integrated acceptance"
    packet["question"] = (
        "Assess these four separable dimensions explicitly: distinctive supported port-building silhouettes "
        "(Tangier versus Barcelona, not just colors), believable connected cargo-container construction, "
        "coastal storage-tank craft/contact, and coherent readable terrain soil/rock/material hierarchy. "
        "Compare paired magnified components with native application crops and whole composition. "
        "Which differences survive at actual size? Identify ANY dimension that regresses even if others improve; "
        "do not let a global terrain change conceal a building/contact regression. Terrain geometry/geography "
        "is intentionally unchanged; evaluate material appearance, not purported new mountains. "
        "Record dimension findings with visible image IDs. A mixed verdict or needs-repair is valid. "
        "Do not infer motion, performance or human approval from stills."
    )
    if profile == "hierarchy-assemblies":
        packet["question"] += (
            " This expanded assembly packet additionally requires separate findings for cranes/silos, "
            "quay fittings/contact, landmarks, district warehouse shells/services/pipes, coastal armor, "
            "and terminal inland soil/rock. Tie or insufficient visibility is preferable to inventing "
            "a gain. Distinguish actual faceted terrain/armor from flat color variation and decorative clutter."
        )
if args.focus == "regional-identity":
    packet["scope"] = "Focused regional material and landmark-readability diagnosis, NOT full assembly or integrated acceptance"
    packet["qualifications"].append(
        "This declared subset retains the complete source diagnostic but does not judge omitted families or views."
    )
    packet["question"] = (
        "Judge two dimensions separately: coherent regional soil/rock material hierarchy across flat ground "
        "and steep faces, and Tangier landmark recognition/separation from its surrounding port at native scale. "
        "Use the full composition, unchanged-pixel native crop and magnified port together. Assess readable "
        "material boundaries, convincing surface character, restrained contrast and geographic coherence "
        "without crediting new geometry from color changes. For the landmark, distinguish construction visible "
        "only in magnification from useful silhouette/material separation at actual size. Identify regressions "
        "in either dimension even if the other improves. A tie or neither is valid; cite visible frame IDs. "
        "Do not assess omitted assembly families, infer motion or performance, or claim integrated acceptance."
    )
if port_profile and not surface_focus:
    if len(mapping) != 26:
        raise ValueError("Expected ten complete-port images, ten native crops, four full native context images and two anchors")
    packet["scope"] = "Five distinctive complete-port compositions plus visible native district/landscape and regional context, NOT integrated acceptance"
    packet["qualifications"] = [
        "Visible A/B filename labels are only in added top padding. Cite those IDs, never tool order.",
        "Five paired complete-port models use one explicit matched 1600x1000 component camera; these are magnified, not native UI evidence.",
        "Five paired native inspector viewport crops are unscaled excerpts of original 3840x2160 application screenshots at CSS1920x1080/DPR2. No component tiles are substituted or magnified.",
        "All full native originals and exact source/crop/padding transforms and hashes are retained outside the blind folder.",
        "Story evidence journey and regional overview each have a full native A/B pair: all original3840x2160 pixels remain untouched, with only36pixels of external label padding. No scaling, cropping or masks; inspect at actual pixel scale rather than inferring detail from a display-fit thumbnail.",
        "Western ports and reverse installation context plus all fixed pre-rolls and exact repeats remain in the complete diagnostic but are not additional images in this26-image packet.",
        *technical_qualifications,
        "The two retained intent anchors guide coherent premium miniature craft, not surveyed/authentic port reconstruction.",
        "comparisonBasis is mandatory: booleans describe subjectVariant relative to referenceVariant, never chronology. For ties still state a direction.",
        "All five ports require findings. An insufficient-native-visibility result is legitimate, not approval or a reason to enlarge the crop.",
        "If any required port pair, native context pair or intent image was not inspected, return BLOCKED with missingFiles; do not approve a reduced subset.",
        "Judge visible native district/landscape coherence and regional regressions separately. Occluded, unreadable or omitted families remain unapproved; these context frames cannot establish whole-scene acceptance. No still-image preference waives any Story repeat, geography, camera, contact, functional, motion or human gate.",
    ]
    packet["requiredCoverage"] = {
        "ports": [{"portId": "port-" + port,
                   "componentFiles": [label + "-port-composition-" + port + ".png" for label in ["A", "B"]],
                   "nativeFiles": [label + "-native-port-" + port + "-native.png" for label in ["A", "B"]]}
                  for port in ports],
        "intentFiles": ["intent-1.png", "intent-2.png"],
        "nativeContextPairs": [{"scenarioId": name, "files": [label + "-" + name + ".png" for label in ["A", "B"]]}
                               for name in plan["packetContextIds"]],
        "omittedContextNotVisuallyApproved": [view["id"] for view in plan["context"] if view["id"] not in plan["packetContextIds"]],
    }
    packet["question"] = (
        "Compare all five complete ports: Sines, Barcelona, Tangier, Odesa and Ain Sokhna. For each, judge coherent "
        "massing/rhythm, connected believable construction, grounded contact, restrained materials and a legible "
        "site composition rather than extra disconnected details. Separately judge cross-port distinctness: can "
        "the three bulk ports and two container ports be told apart through silhouettes/layout/rhythm, not colors "
        "alone? Cite paired visible complete-port and native inspector IDs for every finding. Differences visible "
        "only under magnification are not native-use-scale gains. Distinguish per-port coherence from across-port "
        "recognition; do not trade one port's regression against another port's improvement. Native crops may be "
        "too small to support a conclusion: insufficient-native-visibility, tie, mixed and neither are valid. "
        "Additionally inspect the full native Story evidence-journey and regional-overview A/B pairs for visible "
        "district/landscape coherence and regional regressions, citing their visible IDs. Distinguish what is actually "
        "readable from occluded or too-small features; insufficient visibility is legitimate. Do not approve "
        "unreadable, occluded or omitted families, or infer whole-scene acceptance from these two context views."
    )
    packet["outputSchema"].update({
        "assetReadiness": "qualified-local-candidate or needs-repair or neither or insufficient-native-visibility",
        "perPort": [{"portId": "port-" + port, "componentIds": [], "nativeIds": [],
                     "coherence": "", "nativeVisibility": "sufficient or insufficient-native-visibility",
                     "preferred": "A or B or tie", "useScaleImprovement": False,
                     "materialVisualRegression": False, "finding": ""} for port in ports],
        "crossPortDistinctness": {
            "inspectedPortIds": ["port-" + port for port in ports],
            "bulkPorts": {"ids": [], "finding": ""},
            "containerPorts": {"ids": [], "finding": ""},
            "silhouetteLayoutVersusColorOnly": "", "nativeEvidenceSufficient": False,
            "preferred": "A or B or tie", "confusablePairs": [], "finding": "",
        },
        "nativeContextFindings": [{
            "scenarioId": name, "ids": [], "visibleFamilies": [], "occludedOrUnreadableFamilies": [],
            "nativeVisibility": "sufficient or insufficient-native-visibility",
            "visibleDistrictLandscapeFindings": "", "visibleRegionalFindings": "",
            "preferred": "A or B or tie", "useScaleImprovement": False,
            "materialVisualRegression": False, "finding": "",
        } for name in plan["packetContextIds"]],
        "occludedOrUnreadableFamiliesNotApproved": True,
        "omittedFamiliesNotApproved": True,
    })
if surface_focus:
    expected_count = 2 + 2 * (len(clarity["contextIds"]) + len(clarity["portIds"]) +
                             (len(clarity["portIds"]) if clarity["components"] else 0) +
                             len(clarity["neutral"])) if clarity_focus else 10
    if len(mapping) != expected_count:
        raise ValueError(f"Expected exactly {expected_count} images in the frozen selection")
    context_ids = clarity["contextIds"] if clarity_focus else surface_plan["contextIds"]
    packet["scope"] = "Native water, local landform and regional surface hierarchy diagnosis, NOT integrated acceptance"
    packet["qualifications"] = [
        "Visible A/B labels are only in external36pixel padding; cite IDs, never response order or inferred chronology.",
        "All eight application images preserve every original3840x2160 pixel at CSS1920x1080/DPR2. No crop, resize, blur, sharpening or mask.",
        "Both intent anchors also retain their original dimensions and content pixels; exact originals and label mappings are retained outside the blind folder.",
        *technical_qualifications,
        "The complete112-frame diagnostic retains five component pairs, five native inspectors, all contexts, fixed pre-rolls and exact repeats; this selected10-image packet does not approve omitted component/inspector detail.",
        "Judge full native views at actual pixel scale; display-fit thumbnails alone cannot establish surface detail or tiny fittings.",
        "comparisonBasis is mandatory; every improvement/regression flag describes subjectVariant relative to referenceVariant, not chronology. Mixed gains and regressions must both remain explicit.",
        "Inspect all ten images or return BLOCKED with exact missingFiles. Unreadable, occluded or omitted families remain unapproved.",
        "Still images cannot establish animation, shimmer-free movement, performance, human comfort or whole-scene acceptance. No preference waives required technical or exact-repeat failures.",
    ]
    packet["question"] = (
        "Compare actual visible water, regional terrain and local landform/material hierarchy across all four native context pairs. "
        "Assess coherent ridge/valley structure, readable rock/soil boundaries, believable material scale, grounded outcrops, "
        "water surface structure and reflection clarity. Distinguish genuine useful form from random noise, smooth smears, "
        "applied bands, over-sharpened edges, sparkle or inflated contrast. Use the two intent anchors for coherent miniature "
        "craft, not literal generated geography. Judge each pair separately with visible IDs, accounting for obscuring UI. "
        "Inspect any readable quay fittings, conveyors, vessels and port structures for regressions rather than letting a "
        "terrain improvement conceal damage elsewhere. Do not claim new geographic accuracy or infer detail from names. "
        "Native visibility may be insufficient: tie, mixed and needs-repair are legitimate. Declare exactly which surface "
        "and object families cannot be judged. Differences only apparent after imaginary magnification are not native gains."
    )
    packet["meaningfulImprovement"] = surface_plan["meaningfulImprovement"]
    packet["requiredCoverage"] = {
        "nativeContextPairs": [{"scenarioId": name, "files": [label + "-" + name + ".png" for label in ["A", "B"]]}
                               for name in context_ids],
        "intentFiles": ["intent-1.png", "intent-2.png"],
        "omittedFamiliesNotApproved": ["magnified complete-port construction", "dedicated native port inspectors",
                                       "occluded or unreadable fittings and terrain", "motion and human acceptance"],
    }
    packet["outputSchema"].update({
        "assetReadiness": "qualified-local-candidate or needs-repair or neither or insufficient-native-visibility",
        "nativeContextFindings": [{
            "scenarioId": name, "ids": [], "visibleFamilies": [], "occludedOrUnreadableFamilies": [],
            "nativeVisibility": "sufficient or insufficient-native-visibility",
            "terrainLandformFindings": "", "waterFindings": "", "objectLegibilityFindings": "",
            "preferred": "A or B or tie", "useScaleImprovement": False,
            "materialVisualRegression": False, "finding": "",
        } for name in context_ids],
        "occludedOrUnreadableFamiliesNotApproved": True,
        "omittedFamiliesNotApproved": True,
    })
if clarity_focus:
    packet["scope"] = f"Prospectively frozen {clarity['id']} clarity comparison; not canonical or human approval"
    packet["qualifications"] = [
        "Labels are added only in external36pixel padding. All source content pixels and original-size intent anchors are retained.",
        "Full native contexts are3840x2160 at CSS1920x1080/DPR2; native inspector crops remain unscaled. Component and neutral views are1600x1000 diagnostic views, not proof of native detail.",
        "Neutral views show actual scene geometry using one common neutral material and the same production lights/camera for both variants; inspect these before finished views.",
        *technical_qualifications,
        "The full112 primary frames remain mandatory; any neutral supplements also have retained exact repeats. This selected packet does not approve omitted families.",
        "Declare one comparisonBasis. All gain/regression flags use that direction; never infer chronology or silently reverse mixed findings.",
        f"Inspect every one of the{expected_count}files or report BLOCKED/missingFiles. Occlusion and subpixel details are not approval.",
        "Stills do not establish motion, shimmer-free rendering, performance, comfort or human approval.",
    ]
    packet["meaningfulImprovement"] = clarity["criterion"]
    packet["question"] = (
        "Judge the declared criterion: " + clarity["criterion"] +
        " Cite visible IDs and separate gains from regressions, including mixed outcomes. "
        "Use actual intended scale, not detail imagined from names or magnification. "
        "Intent anchors indicate coherent miniature craft, not generated geographic truth. "
        "A tie, needs-repair or insufficient visibility is legitimate."
    )
    packet["requiredCoverage"]["omittedFamiliesNotApproved"] = [
        "All views not supplied in this packet", "subpixel or occluded construction", "motion and human acceptance"]
    packet["requiredCoverage"]["nativePortPairs"] = clarity["portIds"]
    packet["requiredCoverage"]["neutralGeometryPairs"] = [view["id"] for view in clarity["neutral"]]
    if clarity["portIds"]:
        packet["outputSchema"]["perPort"] = [{
            "portId": port, "ids": [], "nativeVisibility": "sufficient or insufficient-native-visibility",
            "preferred": "A or B or tie", "useScaleImprovement": False,
            "materialVisualRegression": False, "finding": "",
        } for port in clarity["portIds"]]
    if clarity["neutral"]:
        packet["outputSchema"]["neutralGeometryFindings"] = [{
            "id": view["id"], "ids": [], "preferred": "A or B or tie", "finding": "",
        } for view in clarity["neutral"]]
    if clarity["id"] == "construction":
        packet["outputSchema"]["familyFindings"] = [{
            "family": name, "ids": [], "nativeVisibility": "sufficient or insufficient-native-visibility",
            "preferred": "A or B or tie", "useScaleImprovement": False,
            "materialVisualRegression": False, "finding": "",
        } for name in ["crane joints", "vessel supports", "warehouse wall/roof connections"]]
(blind / "packet.json").write_text(json.dumps(packet, indent=2) + "\n")
print(json.dumps({"packet": str(blind), "images": len(mapping)}))
