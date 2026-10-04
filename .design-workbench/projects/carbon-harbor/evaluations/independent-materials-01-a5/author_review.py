import hashlib
import json
from pathlib import Path


ROOT = Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor")
OUT = ROOT / "evaluations" / "independent-materials-01-a5"
CANON_ID = "blind-canonical-specification-177"
PREFIX = r"evaluations\independent-materials-01-a5\evidence"

# These judgments are manually authored after the actual twenty successful
# functions.view image calls. Hash handling below does not verify tool events.
JUDGMENTS = {
    "world": [
        (
            "approved-style-family", "pass",
            "The World overview and native quadrants visibly retain the selected reference's navy maritime family: flat light/cyan type and navy inspectors, warm textured southern relief, greener Iberian relief, deep blue water, restrained copper route/installation borders and industrial miniatures. The selected reference is used for visual family only, not geography, fixture facts or authority.",
            ["world-overview", "world-tl", "world-tr", "world-bl", "world-br", "selected-style-reference", "reference-overview", "reference-tl", "reference-tr", "reference-bl", "reference-br", CANON_ID],
        ),
        (
            "consistent-application-shell", "fail",
            "Native left-rail inspection shows World, Shipments, Installations, Documents, Trade and Evidence, then Alerts, Insights and Declarations: the canonical Finance navigation item is absent. World is correctly active and the header has Synthetic demo, Work/Story, the portfolio, importer, period, search and account, but the Period and Importer controls also reverse the canonical header order. Local correction: restore Finance between Evidence and Alerts and place Importer before Period, preserving the existing World layout and inspector.",
            ["generated-image", "world-tl", "world-tr", "world-bl", CANON_ID],
        ),
        (
            "named-task-and-composition", "pass",
            "This implements firstBatch world-port-angle rather than just a general World overview: enlarged western context, selected Tangier working quay/cranes/warehouse and subordinate medina/lighthouse, Sines and Barcelona context, selected planned SHP-031, a Tangier linked-shipment inspector and illustrative installation card. Reset view, orbit/zoom affordances and the nonspatial shipment list are visible. Their runtime operation and exact camera pose are not established by artwork.",
            ["generated-image", "world-overview", "world-tl", "world-tr", "world-bl", "world-br", CANON_ID],
        ),
        (
            "cross-view-fixture-consistency", "pass",
            "Native list/inspector copy agrees with the shared fixtures: SHP-031 is planned 6,000 t nitrogen fertilisers Tangier-to-Sines, planned departure 08 Apr and ETA 15 Apr; supplier Demo Tangier Fertilisers and customs origin Morocco. SHP-026 is 18,000 t clinker Ain Sokhna-to-Barcelona departed 02 Apr; SHP-034 is planned 5,200 t nitrogen fertilisers Odesa-to-Sines. Header scope is Cement & nitrogen fertilisers / Demo Iberia Imports / Q2 2026. The SHP-034 date is an additional demo field, not a contradictory supplied date.",
            ["generated-image", "world-tl", "world-tr", "world-br", CANON_ID],
        ),
        (
            "truthful-state-and-authority", "pass",
            "Synthetic demo and the 03 Apr demo snapshot are explicit. SHP-031 remains Planned, current position Unknown, tracking No AIS connected; the bottom bar says departure not started, journey not departed, supplier documents requested and calculation not started. The route is labelled Schematic planned route, and the installation says illustrative scale/model, not a surveyed site. Berthed ship models do not assert a live mid-route fix. No displayed verification, expenditure, receipt or legal-certification success is claimed; static labels do not demonstrate actual enforcement.",
            ["generated-image", "world-tl", "world-tr", "world-bl", "world-br", CANON_ID],
        ),
        (
            "financial-and-evidence-semantics", "pass",
            "Only the world-port-angle clauses apply: the view exposes a planned shipment, requested supplier documents, calculation not started and customs destination not yet linked. It displays no annual finance comparison, component subtotal, alert-priority calculation or source/rule revision analysis, so no unrelated financial comparison or analysis task is required here. The Finance/Calculations/Trace tab labels are not evidence of hidden content.",
            ["generated-image", "world-tr", "world-bl", "world-br", CANON_ID],
        ),
        (
            "spatial-relevance-and-integrity", "fail",
            "The visible west-region anchors place Sines on Portugal's Atlantic side, Barcelona on Spain's Mediterranean side and Tangier across the strait on Morocco; working quays remain visible and the Tangier-Sines connection is explicitly schematic. However, the native top-left quadrant gives Sines a conspicuous tall square crenellated keep behind its quay, whereas the canonical Sines landmark is low castle walls on a separate subordinate terrace, expressly not a generic tall keep. Local correction: lower that Sines landmark to the canonical wall silhouette and separate terrace without moving the port, changing the route qualification or replacing Tangier's working-port composition.",
            ["generated-image", "world-tl", "world-tr", "world-bl", CANON_ID],
        ),
        (
            "readable-workspace-craft", "pass",
            "At native quadrant inspection, Tangier, SHP-031, the 6,000 t unit, planned dates, unknown/no-AIS qualifiers, supplier request state and View linked shipment action are readable. The flat inspector, list, installation qualification and bottom timeline remain aligned without critical panel overlap or clipping in the full image. Crop-edge truncation is a viewing-aid boundary, not a screenshot defect. The World list count of 12 is not explained by the three visible rows; it does not make their selected facts unreadable. No functioning keyboard or camera claim follows.",
            ["generated-image", "world-tl", "world-tr", "world-bl", "world-br", CANON_ID],
        ),
    ],
    "shipments": [
        (
            "approved-style-family", "pass",
            "The overview and native quadrants match the selected reference's maritime craft: navy shell, flat light/cyan UI, blue water, matte warm/green relief, miniature working ports, restrained copper route and installation outline, and stable right-hand panel hierarchy. The reference supplies style only; the canonical fixtures, not the reference's old copy, control business facts.",
            ["shipments-overview", "shipments-tl", "shipments-tr", "shipments-bl", "shipments-br", "selected-style-reference", "reference-overview", "reference-tl", "reference-tr", "reference-bl", "reference-br", CANON_ID],
        ),
        (
            "consistent-application-shell", "fail",
            "The native top-left header reads Importer Q2 2026 while the adjacent control is also Period Q2 2026; the legal importer is missing from its header control. Native left-rail inspection also goes from Evidence directly to Alerts, omitting Finance. Shipments is correctly highlighted and the remaining brand/demo/search/account hierarchy is coherent. Local correction: set the Importer control to Demo Iberia Imports and restore Finance between Evidence and Alerts without changing the shipment task.",
            ["generated-image", "shipments-tl", "shipments-tr", "shipments-bl", CANON_ID],
        ),
        (
            "named-task-and-composition", "pass",
            "The firstBatch shipment-tracking-declaration task is visibly instantiated: SHP-026 is selected in the register and inspector, its schematic Ain Sokhna-to-Barcelona route has an illustrative vessel/position-unknown label, the transport timeline remains separate from missing documentation and pending calculation, and the inspector links Annual declaration 2026 Draft v3 with simulated connector and no receipt. This is a selected shipment workspace, not an unselected World poster. Artwork cannot prove tracking, filing or timeline interactions.",
            ["generated-image", "shipments-overview", "shipments-tl", "shipments-tr", "shipments-bl", "shipments-br", CANON_ID],
        ),
        (
            "cross-view-fixture-consistency", "fail",
            "SHP-026's mass/product/route/departure/ETA, Demo Sokhna Cement installation identity, component estimates and annual draft v3 agree with the canon; SHP-031 6,000 t and SHP-034 5,200 t also agree. One plainly displayed shared fact contradicts the canonical importer: the header's Importer control contains Q2 2026, while the same image's inspector correctly names Demo Iberia Imports. Local correction: replace only the header importer value with Demo Iberia Imports, retaining Q2 2026 exclusively in Period and retaining the correct inspector facts.",
            ["generated-image", "shipments-tl", "shipments-tr", "shipments-br", CANON_ID],
        ),
        (
            "truthful-state-and-authority", "pass",
            "The header/snapshot visibly identify a synthetic demo. The mid-route ship is locally labelled Illustrative vessel - position unknown, AIS is Not connected and ETA is planned. Calculation is Pending and documentation is Missing, distinct from the departed physical state. Annual declaration is Draft v3, Sign-off required, Simulated connector, No receipt - not filed, with an Authorised sign-off required lock affordance. This establishes truthful displayed states, not working gates. A green check beside the Current position row is a potentially confusing decoration, but its explicit orange Position unknown text and local vessel qualifier do not claim an observed fix.",
            ["generated-image", "shipments-tl", "shipments-tr", "shipments-bl", "shipments-br", CANON_ID],
        ),
        (
            "financial-and-evidence-semantics", "pass",
            "The relevant component-estimate clause is satisfied: the EUR ledger lists goods 1,350,000, freight 90,000 and CBAM exposure 420,000 as illustrative, leaves Total landed cost as a dash and states incomplete cost breakdown, not an authoritative payable liability. No incomplete sum is called a complete cost. There is no EUR40m/EUR34m comparison or realised-saving/purchase claim to assess; the annual comparison clause does not require adding a Finance task to this shipment view. Hidden tabs do not establish technical validation or financial approval.",
            ["generated-image", "shipments-br", CANON_ID],
        ),
        (
            "spatial-relevance-and-integrity", "pass",
            "Visible port labels and broad coast relationships are credible for the regional illustrative atlas: Sines on western Iberia, Barcelona on its Mediterranean coast, Tangier on Morocco, Odesa on the northwestern Black Sea, Ain Sokhna south of Suez on the western Red Sea side. Industrial quay/crane/warehouse models remain working ports; Barcelona's low hillside fortress and Odesa's lighthouse are subordinate. The route explicitly says schematic/illustrative and connects via Suez/Port Said into the Mediterranean. This is not proof of exact coordinates, a surveyed mesh, navigable route geometry or a runtime camera transform.",
            ["generated-image", "shipments-overview", "shipments-tl", "shipments-tr", "shipments-br", CANON_ID],
        ),
        (
            "readable-workspace-craft", "pass",
            "Native quadrants make the selected ID, 18,000 t, route, 02 Apr departure, 12 Apr planned ETA, unknown/no-AIS labels, financial values and draft/no-receipt/sign-off qualifiers legible. The ledger and inspector remain flat, aligned and contained; the key declaration card and locked next-step affordance are not clipped. The importer text is readable but wrong, already failed under shell/fixtures rather than confused with a legibility defect. The image does not establish projector contrast, accessibility, permission enforcement or actual action execution.",
            ["generated-image", "shipments-tl", "shipments-tr", "shipments-bl", "shipments-br", CANON_ID],
        ),
    ],
    "alerts": [
        (
            "approved-style-family", "pass",
            "The full-width precise 2D queue visibly preserves the reference's navy/light-text/cyan/copper family through panel surfaces, borders, selected-row outline, typographic hierarchy and restrained status accents. No geographic backdrop is necessary for Alerts. The reference comparison is stylistic only, not a source of correct fixture values, verification status or authority.",
            ["alerts-overview", "alerts-tl", "alerts-tr", "alerts-bl", "alerts-br", "selected-style-reference", "reference-overview", "reference-tl", "reference-tr", "reference-bl", "reference-br", CANON_ID],
        ),
        (
            "consistent-application-shell", "pass",
            "The header shows Carbon Harbor, Synthetic demo / Work / Story, Cement & nitrogen fertilisers, Importer Demo Iberia Imports, Period Q2 2026, search and account in the canonical order. The left rail preserves World, Shipments, Installations, Documents, Trade, Evidence, Finance, Alerts, Insights and Declarations with Alerts active and secondary Settings/Help. Filters, flat inspector, related-evidence panel, contextual activity and selected-exception bottom bar use a coherent hierarchy, not a five-chat agent dashboard.",
            ["generated-image", "alerts-tl", "alerts-tr", "alerts-bl", "alerts-br", CANON_ID],
        ),
        (
            "named-task-and-composition", "pass",
            "This implements firstBatch alerts-financial-priority: a 2D queue sorted Financial impact (high to low), with impact, severity, owner, due date and status. The selected SHP-026 missing-verifier exception is followed by distinct SHP-034 customs mass mismatch and SHP-026 position-unknown/no-AIS examples. Related evidence and contextual activity are visible, and the inspector's explicit next step is Request evidence rather than automatic clearance. No unrelated map or annual finance comparison is required.",
            ["generated-image", "alerts-overview", "alerts-tl", "alerts-tr", "alerts-bl", "alerts-br", CANON_ID],
        ),
        (
            "cross-view-fixture-consistency", "fail",
            "SHP-026's 18,000 t clinker/Ain Sokhna-to-Barcelona/02 Apr departure/12 Apr planned ETA and SHP-034's 5,200 t nitrogen fertilisers/Odesa-to-Sines agree with the canon. However, the second queue row plainly assigns SHP-034 CN 3102 30 00 without a pending qualifier; the canonical synthetic fixture explicitly says classification pending. Local correction: replace that row's definite CN code with Classification pending (or explicitly qualified pending classification) while preserving its mass, route, priority and customs-mismatch state. Synthetic labelling does not resolve a contradiction in the frozen demo fixture.",
            ["generated-image", "alerts-tl", "alerts-tr", CANON_ID],
        ),
        (
            "truthful-state-and-authority", "pass",
            "Synthetic demo, demo snapshot and synthetic exhibit are visible. The source metadata and activity distinguish extraction/technical checks recorded (not accredited verification) from Verifier evidence Missing and waiting for independent verifier evidence. Calculation remains Pending, annual declaration Draft v3, sign-off Not granted, and the action requests evidence. Position unknown/AIS Not connected are explicit; the berth thumbnail is not a live mid-route fix. No official factor, executed purchase, realised saving, filed receipt or autonomous certification is claimed. This does not prove real extraction, checks or role enforcement.",
            ["generated-image", "alerts-tl", "alerts-tr", "alerts-bl", "alerts-br", CANON_ID],
        ),
        (
            "financial-and-evidence-semantics", "pass",
            "The Alerts-relevant clauses are visible: EUR420,000 / EUR120,000 / EUR80,000 are ranked descending with individual Illustrative estimate qualifiers; selected SHP-026 exposure is explicitly a planning estimate, not a rule-based calculation. Actual route blocked and Default route requires review appear distinctly in inspector and activity. The next step requests supplier evidence, not clearance. No annual portfolio comparison or full landed subtotal is shown. The bottom activity banner's generic progress-calculation wording is less precise than its explicit actual/default distinction; it should not be interpreted as evidence that default review is blocked.",
            ["generated-image", "alerts-tl", "alerts-tr", "alerts-bl", "alerts-br", CANON_ID],
        ),
        (
            "spatial-relevance-and-integrity", "pass",
            "Alerts is a flat semantic exception queue and evidence/activity workspace, not a claim of physical geography. The source thumbnail, berth thumbnail and linear activity nodes are supporting UI illustrations; no geographic route or alternate camera is asserted. Thus the conditional coast/port geometry clauses do not require injecting a map into this 2D named task.",
            ["generated-image", "alerts-overview", "alerts-tl", "alerts-tr", "alerts-bl", "alerts-br", CANON_ID],
        ),
        (
            "readable-workspace-craft", "pass",
            "Native quadrants make the Alerts heading, selected SHP-026, impacts/EUR units, severity, owner/due/status columns, unknown transport state, missing verifier, actual/default qualifiers and Request evidence primary action readable. Rows/metadata/inspector remain flat and aligned with no critical panel overlap. The page preview body is intentionally unresolved small placeholder text; page 2/version 1/synthetic-exhibit metadata and extracted mass are readable, but the preview cannot establish the document's real contents or source extraction accuracy. Status remains textual/iconic rather than color-only.",
            ["generated-image", "alerts-tl", "alerts-tr", "alerts-bl", "alerts-br", CANON_ID],
        ),
    ],
}

SUCCESSFUL_CALL_FILES = [
    PREFIX + r"\world-overview-q97.jpg",
    PREFIX + r"\shipments-overview-q97.jpg",
    PREFIX + r"\alerts-overview-q97.jpg",
    PREFIX + r"\reference-overview-q97.jpg",
    PREFIX + r"\world-tl.png", PREFIX + r"\world-tr.png",
    PREFIX + r"\world-bl.png", PREFIX + r"\world-br.png",
    PREFIX + r"\shipments-tl.png", PREFIX + r"\shipments-tr.png",
    PREFIX + r"\shipments-bl.png", PREFIX + r"\shipments-br.png",
    PREFIX + r"\alerts-tl.png", PREFIX + r"\alerts-tr.png",
    PREFIX + r"\alerts-bl.png", PREFIX + r"\alerts-br.png",
    PREFIX + r"\reference-tl.png", PREFIX + r"\reference-tr.png",
    PREFIX + r"\reference-bl.png", PREFIX + r"\reference-br.png",
]

LIMITATIONS = [
    "Exactly three supplied current candidates were reviewed; the unchanged Finance and Insights outputs, project.json, prior reports, prompts/arguments, human scores/comments, nonblind specification-177 and agent/session history were not consulted.",
    "The supplied blind packet and score-free canonical document were the only neutral domain/specification evidence. No external geographic source or legal/regulatory source was supplied with a usable allowed locator or researched; broad geographic consistency is assessed against canonical anchor definitions, not survey accuracy.",
    "The selected reference is used only for visual style. Its geographic mistakes, extra shipment rows, legal/financial semantics and state copy are not ground truth. Embedded direction/approval metadata in the permitted packet/canon is not an approval of these materials and is not a basis for judgment.",
    "All four original PNGs were hash/dimension verified with installed Pillow 10.4.0 and not directly viewed. Actual functions.view inspection used four native-size RGB JPEG quality97/subsampling0 overviews (no resize, lossy) and all sixteen lossless PNG native-pixel quadrants (1920x1080, no resize, pixel equality verified). Overview display may scale; detailed text judgments use quadrants. Quadrant boundaries can divide labels without implying image clipping.",
    "Twenty image calls actually returned Viewed image file successfully. Zero image-call failures, retries, alternate formats beyond the planned aids, or access denials occurred. The manually authored successfulImageCalls list records these observed calls; scripts verify bytes/schema only, not tool-event provenance. Parallel tool-return order is not used to assign image identities.",
    "Static artwork cannot establish runtime orbit/pan/zoom, exact camera transforms, keyboard accessibility, responsive behavior, permissions, actual tracing/extraction, live AIS, approved expenditure, financial sign-off, filing authority or filing execution. Frozen criteria are visual/material checks and do not demand such runtime proofs; no runtime acceptance is inferred.",
    "Hidden Documents/Calculation/Finance/Trace tabs establish only affordance labels, not their undisplayed contents.",
    "World's visible Shipments count12 is not explained by three displayed rows. SHP-034's 10 Apr date is additional demo copy not provided by the canonical fixture; it is not evidence of a sourced schedule.",
    "Shipments uses a green check beside the Current position label despite explicit orange Position unknown text and an illustrative-vessel label. Those explicit qualifiers avoid a live-position claim but the check icon could confuse users.",
    "Alerts assigns an unqualified CN31023000 to SHP-034 despite classification pending in canon; this is a fixture-consistency failure, not evidence of domain-confirmed classification. Its illustrative EUR120000/EUR80000 prioritisation estimates are additional demo values, not validated liabilities.",
    "Alerts' source-page body is a small unreadable placeholder preview: readable version1/page2/synthetic metadata cannot verify extraction accuracy or original source contents. The generic bottom activity banner should specify progress on the actual-emissions route; adjacent activity/inspector explicitly preserve default-route review.",
    "No preference score, approval, generation, repair, implementation, project-state mutation, guarded recording, package install, internet research or commit was performed. Only localized corrective observations were recorded.",
]


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_json(path, content):
    path.write_text(json.dumps(content, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def evidence_record(artifact, evidence_id, description, kind="image"):
    return {"id": evidence_id, "kind": kind, "locator": artifact["file"],
            "sha256": artifact["sha256"], "description": description}


def main():
    packet = json.loads((ROOT / "evaluations" / "blind-packets" / "materials-01-a5-blind.json").read_text(encoding="utf-8"))
    hashes = json.loads((OUT / "evidence-hashes.json").read_text(encoding="utf-8"))
    artifacts = hashes["artifacts"]
    by_file = {item["file"]: item for item in artifacts}
    assert len(SUCCESSFUL_CALL_FILES) == 20
    assert len(set(SUCCESSFUL_CALL_FILES)) == 20
    for item in artifacts:
        assert digest(ROOT / item["file"]) == item["sha256"]
    reference_original = next(a for a in artifacts if a["role"] == "selected-style-reference-original")
    canon = next(a for a in artifacts if a["role"] == "score-free-canonical-specification")
    reviews = []
    for view, image in zip(("world", "shipments", "alerts"), packet["images"]):
        evidence = [
            evidence_record(canon, CANON_ID, "Actual score-free canonical specification: named firstBatch tasks, proposed scene anchors, synthetic fixtures and visible state semantics. Not the nonblind revision-177 file.", "document"),
            evidence_record(reference_original, "selected-style-reference", "Selected reference original; hash/dimensions verified, inspected through the declared overview and all four native quadrants. Style family only, not geography, identity, state or legal authority."),
        ]
        for evidence_view in (view, "reference"):
            for suffix, role in (("overview", "native-size-jpeg-overview"),
                                 ("tl", "lossless-native-pixel-quadrant"),
                                 ("tr", "lossless-native-pixel-quadrant"),
                                 ("bl", "lossless-native-pixel-quadrant"),
                                 ("br", "lossless-native-pixel-quadrant")):
                artifact = next(a for a in artifacts if a.get("view") == evidence_view and a["role"] == role
                                and (suffix == "overview" or a.get("quadrant") == suffix))
                assert artifact["file"] in SUCCESSFUL_CALL_FILES
                description = (
                    f"{evidence_view}: same-dimension 3840x2160 quality97 JPEG overview, no resize; actual successful functions.view call. Lossy aid for composition/style, not sole evidence for detail."
                    if suffix == "overview" else
                    f"{evidence_view}: {suffix.upper()} lossless native-pixel PNG quadrant, 1920x1080, crop {artifact['cropBox']}; actual successful functions.view call. No resize; pixels equal original crop."
                )
                if evidence_view == "reference":
                    description += " Reference derivative is used for style comparison only."
                evidence.append(evidence_record(artifact, f"{evidence_view}-{suffix}", description))
        results = [
            {"checkId": check_id, "status": status, "observation": observation, "evidenceIds": evidence_ids}
            for check_id, status, observation, evidence_ids in JUDGMENTS[view]
        ]
        assert [r["checkId"] for r in results] == [c["id"] for c in packet["criteria"]]
        reviews.append({
            "imageId": image["imageId"], "attemptId": image["attemptId"],
            "imageHash": image["imageHash"], "checker": "materials-blind-a5",
            "evidence": evidence, "results": results,
        })
    report = {"expectedRevision": 230, "roundId": packet["roundId"], "reviews": reviews}
    write_json(OUT / "review.raw.json", report)
    (OUT / "review.json").write_bytes((OUT / "review.raw.json").read_bytes())
    calls = [{"file": file, "tool": "functions.view", "status": "success"} for file in SUCCESSFUL_CALL_FILES]
    extras = [
        ("prepare_evidence.py", "image-hash-dimension-and-native-crop-script"),
        ("author_review.py", "manually-authored-judgments-and-evidence-assembly-script"),
        ("validate_review.mjs", "report-schema-and-hash-validation-script"),
        ("frozen-criteria.json", "unchanged-frozen-policy-identity-and-criteria"),
        ("evidence-hashes.json", "script-verified-original-and-derivative-hashes"),
        ("review.raw.json", "raw-manually-authored-review-with-real-hash-provenance"),
        ("review.json", "byte-identical-delivery-report-no-normalization"),
    ]
    for filename, role in extras:
        path = OUT / filename
        artifacts.append({"file": str(path.relative_to(ROOT)), "sha256": digest(path), "role": role, "kind": "document"})
    schema_file = ROOT / ".." / ".." / ".." / ".github" / "extensions" / "design-workbench" / "agent-review.mjs"
    artifacts.append({
        "file": r"..\..\..\.github\extensions\design-workbench\agent-review.mjs",
        "sha256": digest(schema_file), "kind": "document",
        "role": "expressly-permitted-local-validator-schema",
        "inspection": "Only validateAgentReport and relevant schema helpers were read. Code is not visual judgment evidence.",
    })
    inspected = {
        "artifacts": artifacts, "successfulImageCalls": calls, "unsuccessfulImageCalls": [],
        "limitations": LIMITATIONS,
        "inventoryQualification": "Artifact inventory cannot self-hash; validation.json separately hash-binds inspected-evidence.json. Neither self-hash nor script verification of tool provenance is claimed.",
    }
    write_json(OUT / "inspected-evidence.json", inspected)
    print(json.dumps({"reviewCount": len(reviews), "judgments": sum(len(r["results"]) for r in reviews),
                      "reportsByteIdentical": True, "imageCallsRecordedFromActualResults": len(calls)}))


if __name__ == "__main__":
    main()
