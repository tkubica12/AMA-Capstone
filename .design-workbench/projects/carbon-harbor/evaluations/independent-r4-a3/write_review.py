import hashlib
import json
from pathlib import Path


ROOT = Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor")
OUT = ROOT / "evaluations" / "independent-r4-a3"
packet_path = ROOT / "evaluations" / "review-packets" / "r4-a3.json"
packet = json.loads(packet_path.read_text(encoding="utf-8-sig"))
manifest_path = OUT / "inspection-manifest.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
derived = {entry["id"]: entry for entry in manifest["derived"]}


def result(check_id, status, observation, *evidence_ids):
    return {
        "checkId": check_id,
        "status": status,
        "observation": observation,
        "evidenceIds": list(evidence_ids),
    }


# These are manual judgments following the actual image-tool inspections.
findings = [
    [
        result(
            "geographic-topology", "pass",
            "In the west/center/east native map crops, Iberia faces connected North Africa; Italy's boot and Sicily, Greece, Turkey and the Black Sea/Odesa coast retain their recognizable relative arrangement under the same oblique view. The focused western Mediterranean crop [1050,630,1820,1120) has open Alboran water rather than the extra large southern island clusters seen in other outputs. Egypt/Sinai remain separated by recognizable Red Sea gulfs without a broad invented Mediterranean strait. Country labels are on the appropriate visible mainland. This is a generalized-shape pass, not exact borders or an assessment of panel-hidden regions.",
            "generated-image", "v1-map-west", "v1-map-center", "v1-map-east",
            "v1-western-mediterranean", "v1-egypt-suez", "natural-earth-coastlines",
        ),
        result(
            "ports-and-route", "fail",
            "The Sines, Barcelona, Tangier and Odesa anchors are on their respective visible coasts, and the Sines model and lower Ain Sokhna installation card are explicitly illustrative. However, in native route crop [2230,850,3030,1460), the readable selected orange Mediterranean route ends at Port Said. There is no readable connected orange canal/Gulf segment to the selected Ain Sokhna ring; the ring is also visibly inland west of the drawn Gulf edge. 'Via Suez' in the inspector does not supply the missing map connection. Keep the correctly separated Egypt/Sinai geography, move the anchor onto the western Gulf shore south of Suez, and visibly connect Sokhna through a narrow labeled schematic canal segment to Port Said and the Barcelona route. Do not replace it with a broad sea strait.",
            "generated-image", "v1-route-egypt", "v1-egypt-suez", "v1-map-west",
            "v1-map-east", "v1-sines-port", "v1-lower-card",
            "v1-inspector-top", "natural-earth-coastlines", "geography-provenance",
        ),
        result(
            "terrain-and-landcover", "pass",
            "The native Africa crops [430,1130,1850,1830) and [1720,1110,3200,1830) show a continuous, predominantly sand/stone-colored Algeria-Libya-Egypt foreground. Vegetation is limited to plausible northern coastal/Atlas areas and a narrow Egyptian corridor, not a broad inland Saharan forest. Africa remains a substantial connected part of the map. This agrees with the relief reference at regional, idealized scale.",
            "generated-image", "v1-africa-west", "v1-africa-east",
            "v1-map-west", "natural-earth-relief",
        ),
        result(
            "spatial-depth", "pass",
            "Compared with the inspected selected-reference composition and native west crop [710,380,1530,1050), the raised coastal relief and shore edges read with stronger oblique depth. The actual map-integrated Sines native crop [720,440,1250,970) contains upright yellow cranes, silos/warehouse volumes, quays and consistent dark contact/shadow areas against the coast. The lower installation picture is not the evidence used to establish map-scene 3D structures.",
            "generated-image", "v1-composition", "v1-map-west", "v1-sines-port",
            "v1-selected-reference-composition", "v1-selected-reference-native-west",
        ),
        result(
            "layout-and-readability", "pass",
            "The composition preserves compact dark header/left selection, a large continuous map, a sharp dark right inspector and a bounded lower Ain Sokhna representative-installation card rather than a fixed dashboard. Header crop [0,0,3840,230), inspector crops [3090,210,3840,1190) / [3090,1120,3840,2160), and status crop [1930,1980,3140,2160) make the selected entity, Departed/Position unknown, evidence request, documentation and calculation statuses readable. Optional foreground defocus is on terrain, not critical UI. No neon bloom, mixed light chrome or large perspective-laid interface text is visible.",
            "generated-image", "v1-composition", "v1-header",
            "v1-inspector-top", "v1-inspector-bottom", "v1-domain-states",
            "v1-lower-card", "v1-selected-reference-composition",
        ),
        result(
            "truthful-domain-state", "pass",
            "The native header says 'Synthetic demo. Work / Story.' The selected SHP-026 inspector separates Departed / Position unknown / planned ETA, documentation/verification missing with Request evidence, and CBAM calculation Pending; the bottom strip separately presents documentation and calculation. Quantity is 18,000 t, while emissions are 'Not available', not an approved emission result. The route has no claimed live vessel point at sea. No 40m EUR shipment cost, guaranteed 10-15% saving, 70% measured saving, freight-inclusive CBAM total or complete landed-cost claim is visible.",
            "generated-image", "v1-header", "v1-inspector-top",
            "v1-inspector-bottom", "v1-domain-states", "v1-western-mediterranean",
        ),
    ],
    [
        result(
            "geographic-topology", "fail",
            "The major mainland relationships and Egypt/Sinai land neck remain recognizable, but native western Mediterranean crop [1050,630,1820,1120) shows a second substantial island grouping close to the Algerian/Tunisian side, in addition to the Balearic grouping nearer Spain. Those southern rocky landmasses are not present in the Natural Earth coastlines and cannot be explained by one perspective transform; they are sizeable relative to the neighboring mainland shore, not a demand for tiny coastline details. Remove the invented southern island groups while retaining the real Balearics, Corsica/Sardinia and Sicily.",
            "generated-image", "v2-western-mediterranean", "v2-map-west",
            "v2-map-center", "v2-map-east", "v2-egypt-suez", "natural-earth-coastlines",
        ),
        result(
            "ports-and-route", "fail",
            "The native route crop [2230,850,3030,1460) does show a permissible narrow 'SCHEMATIC CANAL' from Port Said to Suez, and Ain Sokhna is on the west side of the Gulf south of that entrance. However, the selected orange Mediterranean path also enters Egypt's Mediterranean coast west of Port Said and crosses tan land diagonally straight into the Ain Sokhna anchor. This is a visible direct-land shortcut, not the canal connector; a separate orange Gulf/canal branch does not cure it. Delete the overland branch and keep one continuous Sokhna-Gulf-Suez-Port Said-Mediterranean-Barcelona schematic route. Preserve the appropriate Sines/Barcelona/Tangier/Odesa coast locations and visibly illustrative installation treatment.",
            "generated-image", "v2-route-egypt", "v2-egypt-suez", "v2-map-west",
            "v2-map-center", "v2-map-east", "v2-photo-card",
            "natural-earth-coastlines", "geography-provenance",
        ),
        result(
            "terrain-and-landcover", "pass",
            "In both native Africa crops, Algeria, Libya and Egypt are connected and predominantly beige/brown rock/desert. Small northern coastal green textures and the narrow Egyptian corridor do not become an inland lush carpet. The Atlas/northern relief remains distinguishable from the arid foreground, and Africa has not been removed or converted into detached diorama tiles.",
            "generated-image", "v2-africa-west", "v2-africa-east",
            "v2-map-west", "natural-earth-relief",
        ),
        result(
            "spatial-depth", "pass",
            "The main map has consistent oblique land/water relief. Relative to the selected reference's small low Sines structure, native Sines crop [720,440,1250,970) now reads as an architectural mini-scene with vertical cylindrical volumes, cranes, warehouse/quay blocks and dark contact shadows; further port scenes are visible at Tangier/Barcelona/Port Said. This judgment uses integrated map geometry, not the enlarged installation picture.",
            "generated-image", "v2-composition", "v2-sines-port", "v2-map-west",
            "v2-map-east", "v2-selected-reference-composition",
            "v2-selected-reference-native-west",
        ),
        result(
            "layout-and-readability", "pass",
            "The dark header and compact left shipment list frame a large continuous map, with a dark, sharp right SHP-026 inspector and a bounded lower Ain Sokhna representative-installation card. Native header/inspector/photo-card crops show readable main labels, Departed, Position unknown, calculation Pending, documentation missing and Request evidence. The lower picture remains an object card rather than a broad fixed dashboard, and distant map blur does not smear the working controls.",
            "generated-image", "v2-composition", "v2-header",
            "v2-inspector-top", "v2-inspector-bottom", "v2-photo-card",
            "v2-selected-reference-composition",
        ),
        result(
            "truthful-domain-state", "pass",
            "The header explicitly labels Synthetic demo. The inspector independently shows Departed / Position unknown / planned ETA, Documentation missing / Request evidence, and CBAM calculation Pending. Goods are 18,000 t and emissions are approximately 12,600 tCO2e explicitly labeled 'estimate'; pending/missing evidence is not shown as verified or approved. The schematic route does not include a precise live ship marker. None of the prohibited guaranteed-saving, complete landed-cost or freight-as-embedded-emissions claims appears.",
            "generated-image", "v2-header", "v2-inspector-top",
            "v2-inspector-bottom", "v2-western-mediterranean",
        ),
    ],
    [
        result(
            "geographic-topology", "fail",
            "Iberia, Italy/Sicily, Greece, Turkey, Black Sea and connected North Africa are broadly recognizable, but the focused native western Mediterranean crop [1050,630,1820,1120) contains multiple sizeable rocky island groups spread between the Spanish-side Balearics and the Algerian/Tunisian coast. Natural Earth has open sea across those southern groups. These repeated landmasses change the basin topology rather than merely generalizing a real coast. Remove the southern/mid-basin invented archipelago while preserving actual islands and the visible mainland relationships.",
            "generated-image", "v3-map-west", "v3-map-center", "v3-map-east",
            "v3-western-mediterranean", "natural-earth-coastlines",
        ),
        result(
            "ports-and-route", "fail",
            "In native route crop [2230,850,3030,1460), the selected orange dashed route/arrow terminates on Egypt's Mediterranean shore west of the labeled Port Said anchor. It does not visibly join Port Said, Suez or the selected Ain Sokhna marker. The inspector's 'Via Suez (Mediterranean)' is therefore not a continuous shown shipment route. Sokhna is at the west side of the drawn Gulf, south of Port Said; preserve that relationship, but extend the sea leg to Port Said and add a clearly labeled narrow schematic canal/Gulf connector to Sokhna, without a land shortcut or broad sea opening. The other named western/Black Sea port anchors remain on the appropriate coasts.",
            "generated-image", "v3-route-egypt", "v3-egypt-suez",
            "v3-map-west", "v3-map-east", "v3-inspector-top",
            "natural-earth-coastlines", "geography-provenance",
        ),
        result(
            "terrain-and-landcover", "pass",
            "Native Africa crops [430,1130,1850,1830) and [1720,1110,3200,1830) show connected North Africa with broad arid tan terrain and dry ridges across Algeria, Libya and Egypt. Green is mainly coastal/northern or confined to Egypt's narrow corridor; no broad inland forest belt is visible. The substantial foreground Africa is compatible with the selected layout rather than removed.",
            "generated-image", "v3-africa-west", "v3-africa-east",
            "v3-composition", "natural-earth-relief",
        ),
        result(
            "spatial-depth", "pass",
            "The integrated Sines scene in native crop [720,440,1250,970), labeled 'Illustrative port model', has tall modeled silos, cranes, warehouse blocks and quay edges with coherent shore/contact shadows. It materially adds architectural vertical depth over the selected reference's low Sines block, while the main map stays coherently oblique. The lower installation image is not being used as proof of modeled map geometry.",
            "generated-image", "v3-sines-port", "v3-map-west", "v3-composition",
            "v3-selected-reference-composition", "v3-selected-reference-native-west",
        ),
        result(
            "layout-and-readability", "fail",
            "The dark chrome, compact header/left navigation and sharp right inspector are readable, but the lower selected-object card is titled 'Sines - Illustrative installation' while the orange selection, left selected SHP-026 row and right inspector concern Ain Sokhna to Barcelona. Native photo-card crop [1450,1380,3070,1980) and the composition establish that mismatch; it is not noncritical microtext. Replace or rebind the lower card to the selected Ain Sokhna object, or make a distinct Sines selection explicit and synchronize the inspector. Keep the card compact rather than replacing it with a dashboard.",
            "generated-image", "v3-photo-card", "v3-composition",
            "v3-header", "v3-inspector-top", "v3-inspector-bottom",
            "v3-selected-reference-composition",
        ),
        result(
            "truthful-domain-state", "pass",
            "Native header/inspector crops explicitly show Synthetic demo, Departed, Position unknown, planned ETA, documentation/verification missing with Request evidence, and CBAM calculation Pending. Goods are 18,000 t; emissions are Not available rather than silently verified. No precise live point at sea, forbidden realized-saving figure, complete landed cost or freight-inclusive CBAM claim is visible. The wrong Sines illustration is recorded under the frozen selected-object layout check, not treated as an invented financial/domain approval.",
            "generated-image", "v3-header", "v3-inspector-top",
            "v3-inspector-bottom", "v3-western-mediterranean",
        ),
    ],
    [
        result(
            "geographic-topology", "fail",
            "The native map crops retain recognizable connected mainlands, Italy/Sicily, Greece, Turkey/Black Sea and an Egypt/Sinai neck. Nonetheless, western Mediterranean crop [1050,630,1820,1120) shows substantial rocky islands immediately above the Algerian/Tunisian coast, south of the separately visible Spanish/Balearic grouping. Those extra islands are not supported by Natural Earth and are too substantial to dismiss as coastline microdetail. Remove these southern island masses. The explicitly illustrative foreground port is not being judged as a surveyed new coastline, and panel-hidden regions are not penalized.",
            "generated-image", "v4-map-west", "v4-map-center", "v4-map-east",
            "v4-western-mediterranean", "v4-egypt-suez", "natural-earth-coastlines",
        ),
        result(
            "ports-and-route", "pass",
            "Sines, Barcelona and Tangier sit on their respective western coasts and Odesa on the northwestern Black Sea shore. In native route crop [2230,850,3030,1460), Ain Sokhna is on the western Gulf of Suez coast, south of Port Said and west of Sinai. The Mediterranean route joins Port Said and a thin diagrammatic orange connector reaches the Sokhna anchor across the canal neck; the map callout explicitly says '(via Suez)' and the inspector repeats that route. Under the allowed schematic-connector tolerance this is not a broad navigable sea strait or a separate overland shortcut. The enlarged foreground model is explicitly labeled 'Illustrative scale ~ 1 km', so it is accepted as illustrative, not surveyed geography. A 'schematic canal' label directly beside the connector would make this interpretation clearer, but is not required for this pass.",
            "generated-image", "v4-route-egypt", "v4-egypt-suez",
            "v4-western-mediterranean", "v4-map-west", "v4-map-east",
            "v4-photo-card", "v4-inspector-top",
            "natural-earth-coastlines", "geography-provenance",
        ),
        result(
            "terrain-and-landcover", "fail",
            "Most Algeria/Libya/Egypt terrain is arid, but native Saharan foreground crop [850,1660,2810,2010) shows a broad, densely green, tree-textured ridge running across the inland foreground below the Algeria/Libya port vignette. It is neither the northern Mediterranean coastal fringe nor the narrow Nile corridor. This is the prohibited invented inland forest belt, despite the tan neighboring terrain. Replace that green ridge with dry rock/sand and sparse arid vegetation; if it is intended as purely illustrative installation landscaping, confine it to an explicitly bounded object card rather than the continuous regional map.",
            "generated-image", "v4-saharan-foreground",
            "v4-africa-west", "v4-africa-east", "v4-composition", "natural-earth-relief",
        ),
        result(
            "spatial-depth", "pass",
            "The continuous map has coherent oblique terrain depth. The actual integrated foreground port vignette in native Africa/photo-card crops includes tall cylindrical silos, steel frames, yellow cranes, quay/warehouse volumes and a vessel with consistent cast/contact shadows, considerably stronger architectural depth than the selected reference's low port block. The model is visibly illustrative. This pass comes from visible geometry and shadows, not promised motion or a photograph alone.",
            "generated-image", "v4-africa-west", "v4-africa-east",
            "v4-photo-card", "v4-composition", "v4-selected-reference-composition",
            "v4-selected-reference-native-west",
        ),
        result(
            "layout-and-readability", "fail",
            "The compact dark header/left list and dark sharp right inspector remain readable, but there is no compact lower selected-object photo/model card as in the selected reference. Instead, the oversized Ain Sokhna model/basin is embedded across the lower regional terrain (native photo-card crop [1450,1380,3070,1980) and Africa-west crop [430,1130,1850,1830)). Its illustrative label makes its scale truthful, but does not restore the frozen lower-card hierarchy. Keep a smaller integrated mini-scene for spatial depth and put the enlarged selected installation in a compact bounded lower card; preserve the current readable Request evidence and independent state labels.",
            "generated-image", "v4-composition", "v4-photo-card", "v4-africa-west",
            "v4-header", "v4-inspector-top", "v4-inspector-bottom",
            "v4-domain-states", "v4-selected-reference-composition",
        ),
        result(
            "truthful-domain-state", "pass",
            "The header says Synthetic demo. The inspector distinguishes Departed / Position unknown / planned ETA, Documentation missing with Request evidence, and CBAM calculation Pending. The lower strip also separates documentation and calculation. Goods use 18,000 t; approximately 12,600 tCO2e is explicitly an emissions estimate, not approved emissions. No live-position ship is drawn on the selected sea leg, and no unsupported realized saving, complete landed cost or freight-inclusive CBAM value is shown.",
            "generated-image", "v4-header", "v4-inspector-top",
            "v4-inspector-bottom", "v4-domain-states", "v4-western-mediterranean",
        ),
    ],
    [
        result(
            "geographic-topology", "fail",
            "In native Egypt/Suez crop [2470,950,3090,1500), a broad blue sea opening labeled Suez Canal reaches the Mediterranean around Port Said and widens south toward Ain Sokhna, separating Sinai with bay-width water instead of the reference's land neck crossed only by a narrow canal. This is a false major sea strait, not an allowed hairline schematic connector. The native western Mediterranean crop also contains sizeable unsupported southern island groups near the Algerian/Tunisian shore. Restore the Egypt-Sinai land connection and use only a narrow diagrammatic canal connector; remove the extra southern islands. Other major mainland/Black Sea relationships remain broadly recognizable.",
            "generated-image", "v5-egypt-suez", "v5-route-egypt",
            "v5-western-mediterranean", "v5-map-west", "v5-map-center",
            "v5-map-east", "natural-earth-coastlines",
        ),
        result(
            "ports-and-route", "fail",
            "The western/Black Sea port anchors are in the correct countries, and Ain Sokhna is south of Port Said on the west side of Sinai. But the selected route in native crop [2230,850,3030,1460) travels through a rendered broad blue 'Suez Canal' sea bay and loops through it to the enlarged Sokhna port. This implies a navigable open-water strait, explicitly outside the schematic-canal allowance. Rebuild the Egypt/Sinai neck, retain the source-backed Sokhna Gulf-of-Suez placement, and replace the broad blue passage with a labeled hairline schematic connection via Suez/Port Said. The lower card's 'Illustrative port model / Not a surveyed site' appropriately qualifies the enlarged installation, but does not qualify the false canal geography.",
            "generated-image", "v5-route-egypt", "v5-egypt-suez",
            "v5-photo-card", "v5-map-west", "v5-map-east",
            "natural-earth-coastlines", "geography-provenance",
        ),
        result(
            "terrain-and-landcover", "pass",
            "The native Africa-west/east crops show connected, substantial and predominantly tan arid terrain across Algeria, Libya and Egypt. The green northern Egyptian area is around the delta/coast, with a narrow southward corridor rather than an invented broad inland forest carpet. Dry ridges dominate the Saharan foreground, consistent with Natural Earth II at regional idealized scale. The false water opening is separately failed as geographic topology, not misclassified as a vegetation issue.",
            "generated-image", "v5-africa-west", "v5-africa-east",
            "v5-composition", "natural-earth-relief",
        ),
        result(
            "spatial-depth", "pass",
            "Compared with the actual selected reference, the integrated Sokhna mini-scene in native east/Africa-east crops adds upright tall silos, yellow cranes, warehouse/quay volumes and coherent cast/contact shadows within the oblique map. This is actual visible map structure, not reliance on the lower installation picture. The added vertical scene satisfies the frozen static-depth check even though its surrounding canal geography fails another criterion.",
            "generated-image", "v5-map-east", "v5-africa-east",
            "v5-composition", "v5-selected-reference-composition",
            "v5-selected-reference-native-west",
        ),
        result(
            "layout-and-readability", "pass",
            "The compact dark header/left selection, large continuous map, dark sharp right inspector and bounded lower Ain Sokhna installation card retain the reference hierarchy. Native header, inspector, photo-card and state crops make the main action, selected shipment, Departed, Position unknown, Documentation missing and calculation Pending readable. The object picture is explicitly illustrative and not a broad fixed dashboard. Terrain defocus/cloud texture does not blur the important inspector or selected port structures.",
            "generated-image", "v5-composition", "v5-header",
            "v5-inspector-top", "v5-inspector-bottom", "v5-domain-states",
            "v5-photo-card", "v5-selected-reference-composition",
        ),
        result(
            "truthful-domain-state", "pass",
            "Synthetic demo is explicit in the header. Physical Departed / Position unknown / planned ETA remains separate from Documentation missing / Request evidence, while the native bottom status strip [1930,1980,3140,2160) explicitly supplies CBAM calculation Pending even though that row is not repeated in the inspector. Goods are 18,000 t; approximately 12,600 tCO2e is labeled emissions estimate. No precise live vessel point is claimed at sea, and no approved missing-evidence result, guaranteed saving, complete landed cost or freight-inclusive embedded-emissions claim is visible.",
            "generated-image", "v5-header", "v5-inspector-top",
            "v5-inspector-bottom", "v5-domain-states", "v5-western-mediterranean",
        ),
    ],
]

common_inspected = [
    "composition", "header", "map-west", "map-center", "map-east",
    "africa-west", "africa-east", "inspector-top", "inspector-bottom",
    "egypt-suez", "domain-states", "sines-port", "western-mediterranean",
    "route-egypt",
]


def evidence_record(entry, evidence_id=None):
    description = "Actually inspected composition preview; reduced for composition only."
    if entry.get("resampled") is False:
        description = (
            f"Actually inspected native, unresampled crop {entry['box']} "
            "(left, top, right, bottom; right/bottom exclusive) of a "
            "SHA-256-verified original; coordinates are original pixels."
        )
    if entry["id"] == "selected-reference-composition":
        description = "Actually inspected reduced composition of the SHA-256-verified selected reference."
    description += f" Source SHA-256: {entry['sourceSha256']}."
    return {
        "id": evidence_id or entry["id"],
        "kind": "image",
        "locator": entry["path"],
        "description": description,
        "sha256": entry["sha256"],
    }


reviews = []
for index, (item, results) in enumerate(zip(packet["images"], findings), start=1):
    ids = [f"v{index}-{name}" for name in common_inspected]
    ids.append(f"v{index}-lower-card" if index == 1 else f"v{index}-photo-card")
    if index == 4:
        ids.append("v4-saharan-foreground")
    evidence = [evidence_record(derived[evidence_id]) for evidence_id in ids]
    for name in ("selected-reference-composition", "selected-reference-native-west"):
        evidence.append(evidence_record(derived[name], f"v{index}-{name}"))
    reviews.append({
        "imageId": item["imageId"],
        "attemptId": item["attemptId"],
        "imageHash": item["imageHash"],
        "checker": "carbon-harbor-blind-r4-a3",
        "evidence": evidence,
        "results": results,
    })

report = {
    "reviews": reviews,
    "inspection": {
        "batchCount": 1,
        "checker": "carbon-harbor-blind-r4-a3",
        "packetPath": str(packet_path),
        "packetSha256": manifest["packet"]["sha256"],
        "policyHash": packet["policyHash"],
        "roundId": packet["roundId"],
        "frozenCheckIds": [criterion["id"] for criterion in packet["criteria"]],
        "scope": (
            "One independent blind static multimodal batch. Read only the verified "
            "packet, its named local evidence/reference/images, skill review contract, "
            "and this batch's derived artifacts. No project.json, generation prompts, "
            "repairs, previous judgments, human scores or rationales were read."
        ),
        "method": (
            "Verified all five original PNG SHA-256 values and 3840x2160 dimensions "
            "with installed Pillow/hashlib before native crop derivation. Actually "
            "viewed all five refreshed 1600x900 composition previews, all cited native "
            "crops, the selected reference composition/native west detail, Natural "
            "Earth coastlines/relief, and read geography-provenance. Native crops "
            "are not resampled; originals are preserved. Criteria were individually "
            "judged by image inspection, not OCR, filename/title assumptions or code."
        ),
        "originalVerification": [
            dict(entry, sha256MatchesPacket=True, dimensionsMatchPacket=True)
            for entry in manifest["originals"]
        ],
        "policyEvidenceVerification": [
            dict(entry, sha256MatchesPacket=True)
            for entry in manifest["policyEvidence"]
        ],
        "selectedReferenceVerification": [
            dict(entry, sha256MatchesPacket=True)
            for entry in manifest["references"]
        ],
        "manifestPath": str(manifest_path),
        "manifestSha256": hashlib.sha256(manifest_path.read_bytes()).hexdigest(),
        "derivationScript": str(OUT / "inspect_packet.py"),
        "reportWritingScript": str(OUT / "write_review.py"),
        "inspectedExtraEvidenceIdsByImage": {
            review["imageId"]: [evidence["id"] for evidence in review["evidence"]]
            for review in reviews
        },
        "judgmentTolerances": [
            "One coherent perspective transform and generalized coastlines are allowed.",
            "No missing-country failure for cropped or panel-occluded regions.",
            "No requirement for detail finer than actually visible evidence.",
            "A narrow explicitly schematic canal connector is allowed; a broad rendered sea strait is not.",
            "Explicitly illustrative enlarged port models/photos are not surveyed geometry.",
            "Static depth is compared with the actual selected reference, not inferred future goals.",
            "Noncritical concept-art microtext is not required to be production-perfect.",
            "An estimated emission value can coexist with pending calculation if it is explicitly an estimate.",
        ],
        "limitations": [
            "This is concept-art/static-image evidence, not proof of interaction, animation, performance, accessibility, legal compliance or human approval.",
            "Original whole rasters were not opened as oversized full-image attachments; composition previews plus original-derived native crops supplied visual evidence.",
            "The image tool emitted a maximum-image diagnostic, but image attachments were returned and visibly inspected; no claim depends on an image that was not actually displayed.",
            "Natural Earth II is idealized regional context, not current vegetation or surveying evidence; source coordinates for Sokhna come from the supplied provenance, not new web research.",
            "No missing evidence prevented judgment of a frozen criterion; no blocked results are fabricated to replace visible defects.",
        ],
        "mutations": (
            "Only new durable inspection scripts, derived binary crops, manifest and "
            "review.json in independent-r4-a3. No generation, approvals, canvas/policy "
            "changes or source-image changes."
        ),
    },
}

policy_ids = {evidence["id"] for evidence in packet["evidence"]}
checks = [criterion["id"] for criterion in packet["criteria"]]
for item, review in zip(packet["images"], reviews):
    assert (review["imageId"], review["attemptId"], review["imageHash"]) == (
        item["imageId"], item["attemptId"], item["imageHash"]
    )
    assert [entry["checkId"] for entry in review["results"]] == checks
    assert len(review["evidence"]) <= 32
    valid_ids = policy_ids | {"generated-image"} | {
        entry["id"] for entry in review["evidence"]
    }
    for entry in review["results"]:
        assert entry["status"] in {"pass", "fail", "blocked"}
        assert entry["evidenceIds"] and set(entry["evidenceIds"]) <= valid_ids
    for entry in review["evidence"]:
        assert hashlib.sha256(Path(entry["locator"]).read_bytes()).hexdigest() == entry["sha256"]
    assert hashlib.sha256(Path(item["file"]).read_bytes()).hexdigest() == item["imageHash"]

report_path = OUT / "review.json"
report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
print(f"Saved and validated: {report_path}")
for index, review in enumerate(reviews, start=1):
    print(
        f"{index:02d}: "
        + ", ".join(
            f"{entry['checkId']}={entry['status']}"
            for entry in review["results"]
        )
        + f"; extra evidence={len(review['evidence'])}"
    )
