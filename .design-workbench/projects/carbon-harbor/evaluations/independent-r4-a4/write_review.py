import hashlib
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path


OUT = Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor\evaluations\independent-r4-a4")
manifest = json.loads((OUT / "inspection-manifest.json").read_text(encoding="utf-8"))
packet = json.loads(Path(manifest["packet"]).read_text(encoding="utf-8-sig"))
CHECKER = "carbon-harbor-blind-r4-a4"


def result(check_id, status, observation, *evidence_ids):
    return {
        "checkId": check_id,
        "status": status,
        "observation": observation,
        "evidenceIds": list(evidence_ids),
    }


judgments = {
    1: [
        result(
            "geographic-topology", "fail",
            "Iberia, Italy, Greece, Turkey, the two sea basins and continuous northern Africa are recognizable, but the native Black Sea/Marmara detail shows a continuous tan raised land bridge between Thrace and northwestern Turkey: there is no visible Bosporus water passage. The western crop also adds a substantial chain of rocky islands south of Iberia toward Gibraltar, beyond the Balearics, absent from the coastline reference. These are topology defects, not border or pixel-equality objections. Preserve a water connection between the Black Sea and Marmara and remove the invented western island chain.",
            "v1-west", "v1-islands", "v1-east", "v1-strait-basin", "natural-earth-coastlines",
        ),
        result(
            "ports-and-route", "fail",
            "Sines, Barcelona, Tangier and Odesa are in the appropriate countries/coastal regions. Ain Sokhna is south of Port Said on the Egyptian western Gulf of Suez side, not on the Mediterranean or in Libya. The explicitly labelled schematic canal is allowed. However, the orange sea-route segment/arrow overlaps the southern land edge of Sicily in the native central crop; in the Egypt crop the route continues south along the opposite side of the gulf rather than ending at the selected Sokhna ring. Keep the route in Mediterranean water outside the declared canal and connect its origin to the selected western-shore anchor. The lower card is explicitly illustrative/not surveyed.",
            "v1-west", "v1-islands", "v1-egypt", "v1-east", "v1-card", "natural-earth-coastlines", "geography-provenance",
        ),
        result(
            "terrain-and-landcover", "fail",
            "Much of Algeria, Libya and Egypt is tan/arid, and northern Africa remains connected and present. Nevertheless the native Saharan foreground south of the Algeria label contains a broad dense green forest-like belt and mountain carpet. It is far inland rather than limited Mediterranean coastal vegetation, the Atlas coastal/northwestern zone, or the Nile corridor. The relief reference does not support that regional lush belt. Replace the inland foreground carpet with arid terrain, retaining only geographically plausible localized vegetation.",
            "v1-sahara", "v1-composition", "v1-egypt", "natural-earth-relief", "reference-composition",
        ),
        result(
            "spatial-depth", "pass",
            "The main map is a continuous oblique raised terrain surface with visible coastal side faces and contact shading. The native western crop shows a map-integrated Sines quay/warehouse miniature with vertical walls, roof planes and shadows against the coast. That geometry, not the separate lower installation photograph, supplies the required port depth. The selected reference composition and native western detail were inspected for comparison; no future animation or defocus is being used as proof.",
            "v1-composition", "v1-west", "reference-composition", "reference-main-port",
        ),
        result(
            "layout-and-readability", "pass",
            "Compact dark header and left shipment selection, a large continuous map, a sharp dark inspector and a compact lower installation card retain the reference hierarchy without a broad fixed lower dashboard. SHP-026/Ain Sokhna-to-Barcelona is consistent between the selected list item, inspector and lower card. Native labels and Request evidence are readable; the timeline clearly separates departed/in transit with unknown position, planned arrival, documentation pending and calculation pending. No perspective-laid UI text, mixed light chrome or distracting bloom is apparent. This is static concept evidence, not proof of working software.",
            "v1-composition", "v1-state-sheet", "v1-inspector", "v1-card", "reference-composition", "reference-selected-card",
        ),
        result(
            "truthful-domain-state", "pass",
            "The native header says Synthetic demo. Work / Story. The selected clinker shipment is 18,000 t, physically departed, with position explicitly unknown and ETA planned; documentation verification is missing and CBAM calculation pending. Emissions are Unavailable, with no numerical emissions quantity mislabelled as product tonnes. The map shows a selected route/port, not a precise live vessel point at sea. No verified/approved missing evidence, shipment-level EUR 40m, guaranteed improvement, freight-emissions aggregation or complete landed-cost claim is visible.",
            "v1-state-sheet", "v1-inspector", "v1-composition", "v1-card",
        ),
    ],
    2: [
        result(
            "geographic-topology", "fail",
            "The visible Iberia/Italy/Sicily/Greece/Turkey arrangement, the southern Mediterranean islands, continuous northern Africa and Black Sea basin are recognizable under the oblique view. The focused native Black Sea/Marmara crop nevertheless closes the expected Bosporus connection with a continuous tan terrain ridge joining the European and Anatolian shores. A water basin remains to its southwest but is land-separated from the Black Sea. Restore the visible sea-to-sea passage; this does not require surveyed coastlines or exact legal borders.",
            "v2-west", "v2-islands", "v2-east", "v2-strait-basin", "natural-earth-coastlines",
        ),
        result(
            "ports-and-route", "pass",
            "Sines is on Portugal's Atlantic side, Barcelona on Spain's Mediterranean coast, Tangier on Morocco's northern coast, and Odesa on the northwestern Black Sea coast of Ukraine. Sokhna's selected ring is south of Port Said/Suez on the western Gulf of Suez shore, west of Sinai. The route stays south of Sicily over Mediterranean water and connects Port Said, the explicitly labelled Schematic canal, Suez and Sokhna. The inspector reinforces Suez -> Schematic canal -> Port Said. Illustrative/not-surveyed wording on the lower port card permits enlarged representative port geometry.",
            "v2-west", "v2-islands", "v2-east", "v2-egypt", "v2-inspector", "v2-card", "natural-earth-coastlines", "geography-provenance",
        ),
        result(
            "terrain-and-landcover", "fail",
            "Connected northern Africa and broad tan Algerian/Libyan/Egyptian interior terrain are retained, with a plausible localized Nile strip. The lower native Algeria/Sahara crop, however, contains an extensive dark green forest-like foreground belt extending across inland terrain, not just the Mediterranean coast or Atlas margin. The idealized relief reference supports regional aridity there, not a lush mountain carpet. Remove the broad inland green belt while retaining the continent and geographically limited vegetation.",
            "v2-sahara", "v2-composition", "v2-egypt", "natural-earth-relief", "reference-composition",
        ),
        result(
            "spatial-depth", "pass",
            "The oblique continuous map has modeled relief and readable coastal side faces. Native Sines, Barcelona and Tangier mini-scenes show upright cranes, block-shaped warehouses/quays and adjacent vessels with visible side geometry and grounded shadows. These map-integrated structures provide independent depth evidence, separate from the lower illustrative installation image. The reference composition and native port detail were inspected; defocus and promised animation are not prerequisites or evidence.",
            "v2-west", "v2-composition", "reference-composition", "reference-main-port",
        ),
        result(
            "layout-and-readability", "fail",
            "The reference hierarchy is otherwise retained: compact dark chrome, left SHP-026 selection, large continuous map, sharp dark inspector, and compact Ain Sokhna illustrative card consistent with the selected shipment. Request evidence and the inspector's physical/documentation/calculation information are readable. The native timeline's critical Documentation state is rendered 'Misding', not a valid readable status. This is a critical state label, not optional noncritical microtext. Replace it with clear Missing/Pending wording consistent with the inspector; no general aesthetic score or software-functionality claim is being made.",
            "v2-composition", "v2-state-sheet", "v2-inspector", "v2-card", "reference-composition",
        ),
        result(
            "truthful-domain-state", "pass",
            "Synthetic demo is explicit in the native header. The inspector separately shows Transport departed, current Position unknown, a planned ETA, unavailable emissions, pending CBAM exposure estimate, and missing document verification with Request evidence. The selected clinker quantity is 18,000 t. There is no numerical emissions value requiring tCO2e, live vessel dot at sea, or claim of verified/approved missing evidence. No 40m/10-15%/70% financial promise or complete landed-cost/freight-emissions conflation is displayed. The malformed timeline word is recorded under readability, not treated as evidence of approval.",
            "v2-state-sheet", "v2-inspector", "v2-composition", "v2-card",
        ),
    ],
    3: [
        result(
            "geographic-topology", "fail",
            "Iberia, Italy and Sicily, Greece/Crete, Turkey, Mediterranean and Black Sea remain broadly recognizable and northern Africa is continuous. But the focused native southwestern Black Sea detail shows a continuous land ridge from Thrace into northwestern Turkey across the expected Bosporus passage, cutting off the southwestern water inlet/Marmara from the Black Sea. Preserve a visible water separation/connection there. This is a basin/strait topology issue, not a request for perfect island outlines, surveying precision or visibility of panel-occluded regions.",
            "v3-west", "v3-islands", "v3-east", "v3-strait-basin", "natural-earth-coastlines",
        ),
        result(
            "ports-and-route", "fail",
            "Sines/Barcelona/Tangier/Odesa are on the correct national coastal sides, and Sokhna is south of the Mediterranean Port Said entrance on the western Gulf of Suez side, west of Sinai. The native Egypt route, however, is a solid diagonal arrow across Egyptian land west of the Suez marker rather than a shown narrow Suez connection. The map labels Port Said and Suez but does not label that inland connector as a schematic canal; generic schematic-route wording in the separate lower installation card is insufficient to identify the land-crossing segment. Show/label the narrow canal connection explicitly or keep the represented route on water. The lower installation itself is identified as illustrative.",
            "v3-west", "v3-east", "v3-egypt", "v3-inspector", "v3-card", "natural-earth-coastlines", "geography-provenance",
        ),
        result(
            "terrain-and-landcover", "fail",
            "The tan connected North African interior is mostly arid and the Nile vegetation is localized, but a broad forest-like dark green belt dominates the low southern Algerian/Saharan foreground. Its large inland extent is not explained by allowed limited Mediterranean coastal vegetation, Atlas relief or the Nile corridor. Natural Earth II is used only for regional aridity context, not as a present-day vegetation survey. Replace the invented inland lush carpet with arid relief while preserving the continent's visible presence.",
            "v3-sahara", "v3-composition", "v3-egypt", "natural-earth-relief", "reference-composition",
        ),
        result(
            "spatial-depth", "pass",
            "The main world has coherent oblique relief, coastal vertical faces and consistent shading. At Sines the native western crop contains a map-integrated quay and warehouse blocks with clearly visible front/side walls, roof planes and contact shadows. This is sufficient modeled vertical geometry even though it is smaller and less crane-heavy than some variants. The lower illustrative installation image is not counted as proof of 3D port geometry; no animation or optical defocus is inferred.",
            "v3-west", "v3-composition", "reference-composition", "reference-main-port",
        ),
        result(
            "layout-and-readability", "fail",
            "Compact dark header/navigation, central map, sharp dark inspector and compact lower Ain Sokhna card preserve the reference hierarchy, and the selected list/inspector/card identify the same shipment/installation. Request evidence and the inspector are readable. The native timeline's critical Documentation status is 'Msding', an invalid garbled status rather than clear Missing/Pending. Correct this domain-state label; the permission for imperfect noncritical concept microtext does not cover this critical status. No broad lower dashboard, perspective UI text, light/dark chrome mix or neon bloom is the reason for failure.",
            "v3-state-sheet", "v3-inspector", "v3-card", "v3-composition", "reference-composition",
        ),
        result(
            "truthful-domain-state", "pass",
            "The native header explicitly labels Synthetic demo. The selected clinker mass is 18,000 t; the inspector says Departed, Current position Unknown, ETA planned, Emissions Unavailable, CBAM calculation Pending, and document verification missing with Request evidence. These are distinct physical, documentation and calculation states, not a green approved result. A route and static vessel/installation photographs are shown without a precise live vessel point at sea. No numerical emissions unit error, guaranteed financial improvement, or unsupported complete landed-cost or freight-emissions aggregation is visible. Timeline text corruption is a separate readability failure.",
            "v3-state-sheet", "v3-inspector", "v3-composition", "v3-card",
        ),
    ],
    4: [
        result(
            "geographic-topology", "fail",
            "The continuous map preserves recognizable Iberia, Italy/Sicily, Greece, Turkey, northern Africa and the Mediterranean/Black Sea arrangement, with no missing-country penalty for cropped areas. Nevertheless the native southwestern Black Sea/Marmara detail shows an uninterrupted raised land bridge between Thrace and northwestern Turkey, closing the Bosporus water connection. Generalized and oblique cartography does not permit a false sea/strait topology. Restore the visible water passage without changing the retained continent-scale composition.",
            "v4-west", "v4-islands", "v4-east", "v4-strait-basin", "natural-earth-coastlines",
        ),
        result(
            "ports-and-route", "pass",
            "Named western ports remain on their correct national coastal sides and Odesa is on Ukraine's northwestern Black Sea coast. Ain Sokhna is on the Egyptian west side of the Gulf of Suez, south of Port Said, west of Sinai. The displayed connector across the canal zone is explicitly labelled Schematic Canal on the map and 'Schematic Canal / Suez (on land)' in the inspector; this allowed schematic connection is not being judged as surveyed canal geometry. The Mediterranean segment is over water south of Sicily. The selected lower Ain Sokhna image is visibly Illustrative photo / Not a surveyed site.",
            "v4-west", "v4-islands", "v4-east", "v4-egypt", "v4-inspector", "v4-card", "natural-earth-coastlines", "geography-provenance",
        ),
        result(
            "terrain-and-landcover", "pass",
            "The native Algeria/Tunisia foreground is overwhelmingly tan exposed arid relief with limited isolated greener patches, not an extensive inland forest carpet. The visible Libya/Egypt interior is also arid, with a localized Nile strip and geographically plausible Mediterranean/Atlas-edge vegetation. Northern Africa remains continuous and clearly present, modestly recessed rather than removed relative to the selected reference. This regional assessment uses Natural Earth II as idealized relief/aridity context, not a current land-cover survey.",
            "v4-sahara", "v4-egypt", "v4-composition", "natural-earth-relief", "reference-composition",
        ),
        result(
            "spatial-depth", "pass",
            "Main-world relief and coastal walls read coherently in oblique perspective. The native western scene contains modeled cranes, vessels, quays and warehouses at Sines, Barcelona and Tangier, with multiple visible vertical faces and consistent grounded shadows. These main-map miniatures, rather than the separate illustrative lower photo, satisfy the required readable port geometry and improve the spatial impression relative to the inspected selected reference. No defocus or future motion is necessary to reach this result.",
            "v4-west", "v4-composition", "reference-main-port", "reference-composition",
        ),
        result(
            "layout-and-readability", "pass",
            "The functional hierarchy is retained: compact dark header, left selection/navigation, large continuous map, sharp dark right inspector and compact lower illustrative installation card. SHP-026/Ain Sokhna-to-Barcelona matches the inspector and Ain Sokhna card; there is no conflicting selected-object title. Native Request evidence, mass and route labels are clear, and transport/unknown position/planned arrival/documentation pending/calculation pending are legible in the state strips and inspector. No large perspective text, mixed light chrome or distracting neon bloom is apparent. Static concept art does not establish interaction performance.",
            "v4-composition", "v4-state-sheet", "v4-inspector", "v4-card", "reference-composition", "reference-selected-card",
        ),
        result(
            "truthful-domain-state", "pass",
            "Synthetic demo is explicit. The selected 18,000 t clinker shipment is departed with Current position Unknown and a planned ETA; documentation is missing and CBAM calculation pending while emissions are unavailable. Documentation/calculate stages are not shown verified or approved. Route/port selection is not a precise live vessel location; the ship images are static illustrative content. No numerical tCO2e value is shown, so there is no mass/emissions unit conflation. EUR 40m, 10-15% and 70% promises, freight-emissions inclusion and complete landed-cost assertions are absent.",
            "v4-state-sheet", "v4-inspector", "v4-composition", "v4-card",
        ),
    ],
    5: [
        result(
            "geographic-topology", "fail",
            "Iberia, Italy/Sicily, Greece/Crete, Turkey, continuous northern Africa and the Mediterranean/Black Sea basins remain recognizable. The focused native southwestern Black Sea view nevertheless has a tan land ridge joining the European and Anatolian shores across the expected Bosporus connection, with Marmara-like water to its southwest left land-separated from the Black Sea. Restore the visible water connection/separation there. The failure is the false strait topology, not imperfect generalized island outlines or panel-cropped regions.",
            "v5-west", "v5-islands", "v5-east", "v5-strait-basin", "natural-earth-coastlines",
        ),
        result(
            "ports-and-route", "fail",
            "Sines, Barcelona, Tangier and Odesa stay in their appropriate national coastal regions. Sokhna is correctly south of Port Said/Suez on the Egyptian western Gulf of Suez side, west of Sinai; the labelled Schematic Canal itself is allowed. But the native Egypt crop shows the Mediterranean dashed route terminating at the coast west of the Port Said marker, while the separate canal connector begins at Port Said. No visible connector bridges that coastal gap. Join the offshore route to the actual Port Said entrance/declared schematic canal so the depicted Sokhna-to-Barcelona route can be followed continuously, without implying an undeclared land shortcut. The lower installation is labelled illustrative/not surveyed.",
            "v5-west", "v5-islands", "v5-east", "v5-egypt", "v5-card", "v5-inspector", "natural-earth-coastlines", "geography-provenance",
        ),
        result(
            "terrain-and-landcover", "fail",
            "Most Algeria/Libya/Egypt is visibly tan and arid and northern Africa remains connected. The native southern Algeria/Saharan foreground nonetheless contains a broad dense forest-like green mountain carpet extending inland across the lower map. It is not limited to the Mediterranean coast, Atlas edge or Nile corridor. The relief/environment reference supports regional aridity, while not claiming contemporary vegetation accuracy. Replace this extensive inland lush belt with arid terrain and preserve the map's continuous continent.",
            "v5-sahara", "v5-egypt", "v5-composition", "natural-earth-relief", "reference-composition",
        ),
        result(
            "spatial-depth", "pass",
            "The oblique map has coherent raised relief and coastal walls. The native Sines miniature shows a quay/warehouse with visible front and side walls, upper roof geometry and contact shadow at the coast. It qualifies as map-integrated modeled vertical structure even without large cranes. The lower installation image is illustrative and is not the basis for this depth result. Neither distant defocus nor promised animation is required; the inspected reference supplies comparison context only.",
            "v5-west", "v5-composition", "reference-main-port", "reference-composition",
        ),
        result(
            "layout-and-readability", "fail",
            "The compact dark header/left selection, continuous large map, sharp dark right inspector and compact lower Ain Sokhna card retain the reference hierarchy and coherent selected-object identity. Main action and native inspector values are clear. The native timeline renders the critical Documentation state as 'Pesding', not a valid readable state. Replace this with clear Pending/Missing wording consistent with the inspector. This localized critical-label failure is distinct from allowed imperfect noncritical concept microtext; no aesthetic score, defocus requirement or claim of working software is added.",
            "v5-state-sheet", "v5-inspector", "v5-card", "v5-composition", "reference-composition",
        ),
        result(
            "truthful-domain-state", "pass",
            "The native header labels Synthetic demo. The inspector distinguishes physical departure/unknown current position/planned ETA from missing document verification and pending CBAM calculation; selected clinker quantity is 18,000 t and emissions are Unavailable. The highlighted origin/route is not a precise live vessel point at sea, and the installation image is expressly illustrative/not surveyed. No numerical emissions mass uses t in place of tCO2e, and no unsupported 40m/10-15%/70% guarantee, freight-emissions aggregation or complete landed-cost claim is visible. The timeline's malformed label is separately failed for readability.",
            "v5-state-sheet", "v5-inspector", "v5-composition", "v5-card",
        ),
    ],
}

derived = {item["id"]: item for item in manifest["derived"]}
reference_ids = ["reference-composition", "reference-main-port", "reference-selected-card"]
suffixes = [
    "composition", "west", "islands", "east", "egypt", "sahara",
    "inspector", "card", "state-sheet", "strait-basin",
]


def registered_evidence(entry):
    description = entry["description"]
    if "nativeCrop" in entry:
        description += f" Native crop {entry['nativeCrop']} (right/bottom exclusive), unscaled."
    if "nativeCrops" in entry:
        description += f" Native crop placements: {json.dumps(entry['nativeCrops'])}."
    description += f" Derived from SHA-verified original {entry['sourceSha256']}."
    return {
        "id": entry["id"], "kind": entry["kind"], "locator": entry["locator"],
        "description": description, "sha256": entry["sha256"],
    }


reviews = []
for n, image in enumerate(packet["images"], 1):
    evidence_ids = [f"v{n}-{suffix}" for suffix in suffixes] + reference_ids
    reviews.append({
        "imageId": image["imageId"],
        "attemptId": image["attemptId"],
        "imageHash": image["imageHash"],
        "checker": CHECKER,
        "evidence": [registered_evidence(derived[key]) for key in evidence_ids],
        "results": judgments[n],
    })

report = {
    "reviews": reviews,
    "inspection": {
        "checker": CHECKER,
        "completedAt": datetime.now(timezone.utc).isoformat(),
        "scope": "Exactly one fresh blind five-image review batch; frozen r4-a4 packet only.",
        "packet": manifest["packet"],
        "packetSha256": manifest["packetHash"],
        "projectId": packet["projectId"],
        "roundId": packet["roundId"],
        "packetRevision": packet["revision"],
        "policyHash": packet["policyHash"],
        "frozenCriteria": packet["criteria"],
        "hashVerifiedOriginals": manifest["originals"],
        "hashVerifiedPolicyEvidence": manifest["policyEvidence"],
        "hashVerifiedSelectedReference": manifest["references"],
        "nativeDimensionsVerified": "All five originals and selected reference are 3840x2160.",
        "coordinateConvention": manifest["coordinateConvention"],
        "cropMethod": manifest["cropMethod"],
        "compositionMethod": "Existing refreshed 1600x900 output previews; selected reference downsample derived from its verified original.",
        "actualImageViewingTool": "functions.view",
        "successfullyViewedReportEvidenceIds": sorted({item["id"] for review in reviews for item in review["evidence"]}),
        "successfullyViewedFrozenEvidenceIds": ["natural-earth-coastlines", "natural-earth-relief", "geography-provenance"],
        "nativeStateSheets": "Unscaled header, shipment selection and two timeline strips, labelled outside the source pixels to identify variants and coordinate bounds.",
        "evidencePerImage": {review["imageId"]: len(review["evidence"]) for review in reviews},
        "limitations": [
            "Early image-view calls returned an image-limit notice without pixels. Those responses were not inspection evidence; required views were subsequently successfully displayed and inspected.",
            "Original files are hash/dimension verified and examined through native unscaled crops, not a full-size image-tool load of the >10MB originals.",
            "Only registered evidence and the frozen policy references are cited. Additional generated diagnostic crops are not claimed to have supplied reviewed evidence merely because they exist.",
            "Static concept art cannot establish interactivity, performance, real telemetry, software correctness, legal compliance or human approval.",
            "Generalized perspective, illustrative port scale and explicitly labelled schematic canals are allowed; no exact survey, legal-border, aesthetic score or optional-defocus requirement was added.",
            "Natural Earth II is idealized regional environment context, not a contemporary vegetation survey.",
            "No needed evidence remains unavailable; no blocked judgments were necessary.",
        ],
        "excludedInputs": [
            "project.json", "generation prompts", "repairs", "earlier review packets/results",
            "human scores", "builder rationales",
        ],
        "sideEffects": "Only derived inspection artifacts/scripts and this review in independent-r4-a4; no generation, approvals, policy/state changes or nested agents.",
        "summary": [
            {
                "variant": n,
                "imageId": review["imageId"],
                "statuses": {item["checkId"]: item["status"] for item in review["results"]},
            }
            for n, review in enumerate(reviews, 1)
        ],
    },
}

check_ids = [item["id"] for item in packet["criteria"]]
frozen_evidence_ids = {item["id"] for item in packet["evidence"]}
for review in reviews:
    assert Counter(item["checkId"] for item in review["results"]) == Counter(check_ids)
    assert len(review["evidence"]) <= 32
    ids = [item["id"] for item in review["evidence"]]
    assert len(ids) == len(set(ids))
    allowed = set(ids) | frozen_evidence_ids | {"generated-image"}
    for item in review["results"]:
        assert item["status"] in {"pass", "fail", "blocked"}
        assert item["observation"] and item["evidenceIds"]
        assert set(item["evidenceIds"]) <= allowed
    for item in review["evidence"]:
        assert hashlib.sha256(Path(item["locator"]).read_bytes()).hexdigest() == item["sha256"]
for item in manifest["originals"] + manifest["policyEvidence"] + manifest["references"]:
    assert hashlib.sha256(Path(item["locator"]).read_bytes()).hexdigest() == item["sha256"]
assert hashlib.sha256(Path(manifest["packet"]).read_bytes()).hexdigest() == manifest["packetHash"]

path = OUT / "review.json"
path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
saved = json.loads(path.read_text(encoding="utf-8"))
assert len(saved["reviews"]) == 5
totals = Counter(item["status"] for review in saved["reviews"] for item in review["results"])
print(json.dumps({"report": str(path), "reviews": 5, "criteriaPerReview": 6,
                  "statusTotals": dict(totals), "evidencePerReview": 13,
                  "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}, indent=2))
