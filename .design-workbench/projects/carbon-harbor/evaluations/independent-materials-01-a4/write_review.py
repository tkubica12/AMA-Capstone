import hashlib
import json
from pathlib import Path

OUTPUT = Path(__file__).resolve().parent
PROJECT = OUTPUT.parents[1]
PACKET = PROJECT / "evaluations" / "blind-packets" / "materials-01-a4-blind.json"
CANON = PROJECT / "evaluations" / "blind-packets" / "materials-01-a4-canon-blind.json"
packet = json.loads(PACKET.read_text(encoding="utf-8-sig"))
inventory = json.loads((OUTPUT / "artifact-inventory.json").read_text(encoding="utf-8"))
by_file = {artifact["file"]: artifact for artifact in inventory["artifacts"]}
criteria = [criterion["id"] for criterion in packet["criteria"]]
prefix = "evaluations\\independent-materials-01-a4\\evidence\\"
suffixes = [
    ("overview", "native-overview-q97.jpg"),
    ("top-left", "native-top-left.png"),
    ("top-right", "native-top-right.png"),
    ("bottom-left", "native-bottom-left.png"),
    ("bottom-right", "native-bottom-right.png"),
]

# These observations were authored after the 25 successful image calls, not inferred by a script.
observations = {
    "world-tangier": [
        ("pass", "Navy flat chrome, fine light lettering, cyan selection and copper route/installation outline match the selected reference. Deep textured blue water, warm Moroccan relief, greener Iberia, softly lit mountains and miniature crane/quay models retain the maritime family; the enlarged Tangier model is still subordinate to usable panels.", ["overview", "top-left", "top-right", "bottom-right"], True, False),
        ("fail", "Carbon Harbor, Synthetic demo, Work/Story, portfolio/importer/period, search/account and the World highlight are visible and coherent. However the native bottom-left rail labels the Finance position 'Alence' and the Alerts position with a malformed 'Alcerts'-like label, and omits Insights between Alerts and Declarations. This is not the stable named canonical navigation shown in Shipments and Finance. Repair only the rail labels/order to World, Shipments, Installations, Documents, Trade, Evidence, Finance, Alerts, Insights, Declarations; preserve the correct header, active World state and panel hierarchy.", ["overview", "top-left", "bottom-left"], False, True),
        ("pass", "The world-port-angle scenario is visibly a western regional Tangier selection rather than a repeated SHP-026 overview: the foreground working quay, cranes and medina/lighthouse context accompany a Tangier inspector, highlighted planned SHP-031 row, representative fertiliser installation and planned transport bar. Sines and Barcelona supply regional context; Reset view and a flat linked-shipment list/action are visible. Their runtime operation is not established.", ["overview", "top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "SHP-031 is consistently nitrogen fertilisers, 6,000 t, Tangier to Sines, Planned, departing 08 Apr and planned ETA 15 Apr; inspector and bottom bar agree. The other rows show SHP-026 clinker 18,000 t, Ain Sokhna to Barcelona, departed 02 Apr, and SHP-034 nitrogen fertilisers 5,200 t planned. Demo Tangier Fertilisers and Demo Iberia Imports remain in the cement/nitrogen portfolio. TBC on SHP-034's departure does not invent a date.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "Synthetic demo and the 03 Apr demo snapshot are visible. SHP-031 is not departed, with position unknown and tracking source Not connected; its route is explicitly schematic/planned. The installation says illustrative scale and Not a surveyed site. Supplier documents are Requested, calculation Not started, customs Not yet linked and annual declaration Draft. No received verifier approval, AIS fix, filing receipt or purchase is depicted; hidden tabs are not evidence of their contents.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "This Tangier task contains no annual finance comparison, cost subtotal, impact queue or methodology-revision analysis; those conditional clauses do not require adding unrelated finance/insights content. The visible relevant evidence fields stay supplier documents Requested, calculation Not started and annual declaration Draft rather than a completed liability or verification. The Documents/Finance/Trace tab labels alone supply no further evidence.", ["overview", "bottom-right"], False, True),
        ("pass", "The displayed regional relationships are coherent at illustrative atlas scale: Sines is on western Portugal northwest of Tangier, Barcelona is on the Iberian Mediterranean coast northeast of Tangier, and Tangier is on the Moroccan shore south of Iberia. The inspector's 35.787 N, 5.799 W matches its fixed canonical identity. The dashed, explicitly schematic planned corridor is over water. Tangier has a working quay/cranes with a separate raised lighthouse/medina context, not a substituted generic landmark. This does not certify surveyed coastlines or mesh coordinates.", ["overview", "top-left", "top-right", "bottom-left"], False, True),
        ("pass", "Native quadrants make Tangier, SHP-031, 6,000 t, planned dates, unknown position, requested documents and View linked shipment readable. Inspector rows are flat/aligned; the installation qualification and schematic-route label are sufficiently prominent to read without relying on overview scaling. No critical task panel is clipped or overlaps another. The malformed inactive rail labels are a concrete shell failure above, not a claim that the main selection/action text is unreadable.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, False),
    ],
    "shipments-026": [
        ("pass", "The navy/cyan shell, copper route and framed installation, fine light text, deep maritime water, warm southern relief and greener northern relief closely retain the selected reference's visual family. Miniature working ports with cranes and a flat contextual inspector remain craft-consistent; the material is not a poster or neon dashboard.", ["overview", "top-left", "top-right", "bottom-right"], True, False),
        ("pass", "The header follows portfolio, Demo Iberia importer, Q2 period, search and account after Carbon Harbor/Synthetic demo/Work-Story. The complete visible canonical rail has Shipments selected and Finance, Alerts, Insights, Declarations in order. The left register, inspector tab hierarchy and selected-shipment milestone bar retain the common application shell; no five-chat agent dashboard appears.", ["overview", "top-left", "top-right", "bottom-left"], False, True),
        ("pass", "shipment-tracking-declaration is visibly selected on SHP-026/Demo Vessel 026, clinker 18,000 t, Ain Sokhna to Barcelona, departed 02 Apr, ETA planned 12 Apr. A selected register, schematic route with illustrative vessel, separate physical status and open compliance items, bottom milestones, and linked Annual declaration 2026 Draft v3 support this task. The declaration explicitly says simulated connector, no receipt and not filed; it is not merely a hidden declaration tab.", ["overview", "top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("fail", "The shipment rows and selected inspector correctly preserve SHP-026 mass/product/route/dates, SHP-031 planned 6,000 t fertilisers Tangier-to-Sines and SHP-034 planned 5,200 t fertilisers. However the visible installation caption names 'Ain Sokhna Cement Co.' while the score-free canon binds SHP-026 to supplier 'Demo Sokhna Cement'; the Alerts supplier/document explicitly use that canonical name. No visible alias establishes these as the same named party. Repair the installation caption to Demo Sokhna Cement (and its canonical installation binding), preserving Ain Sokhna as the port/location, the correct shipment values and the illustrative-site qualification. The selected style reference is not authority for retaining its old supplier caption.", ["top-left", "top-right", "bottom-right"], False, True),
        ("pass", "Synthetic demo and the 03 Apr snapshot qualify the scene. The mid-route hull is explicitly Illustrative vessel - position unknown; the inspector independently says position unknown and AIS source Not connected. Commercial estimates are illustrative/incomplete and not an authoritative payable liability. Verifier evidence missing, calculation pending and customs needs review remain distinct from departed transport. Draft v3, sign-off required, simulated connector, no receipt and Not filed prevent a fabricated filing/authority claim; this is only a visible gate, not tested authorization.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "The visible EUR components are goods 1,350,000, freight 90,000 and CBAM exposure 420,000, qualified as synthetic/illustrative planning estimates. Total landed cost is a dash with '(incomplete)', not their subtotal labeled a full landed total; the disclaimer denies authoritative payable liability. No EUR 40m/34m comparison appears here, so its annual-target clause is not imposed. The linked annual filing remains Draft v3/sign-off required without treating finance estimates as a filing approval.", ["bottom-right"], False, True),
        ("fail", "Sines, Barcelona, Tangier and Odesa retain plausible coastal relationships, and the sea corridor is explicitly schematic with a qualified illustrative vessel. The lower-right scene nevertheless places the Ain Sokhna crane/quay/berthed-hull miniature on an isolated patch amid tan Egyptian terrain west of the visible Red Sea/Gulf water, rather than joined to that working coast. Its coastal port identity is not preserved by a small blue patch beneath the model. Repair the local Ain Sokhna placement to the canon's western Gulf of Suez shore and connect the quay/berth to visible water; preserve the desert industrial silhouette, neighboring Suez/Port Said context, other port identities, camera family and truthful route labels. The selected reference's similarly approximate art is not geographic authority.", ["overview", "bottom-right"], False, True),
        ("pass", "Native quadrants make SHP-026, vessel name, clinker/18,000 t, departed/ETA dates, position unknown/AIS not connected, incomplete money components, annual Draft v3/no receipt and Authorised sign-off required readable. Flat rows and the bounded installation inset do not cover critical fields; the disabled-looking sign-off gate is legible. No functioning interaction or permission enforcement is inferred, and native crops avoid relying on the smaller rendered overview for text.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, False),
    ],
    "finance-annual": [
        ("pass", "The full precise 2D page retains the reference's navy panels, cyan selection, light fine lettering, restrained copper qualification boxes, thin borders and consistent ship thumbnail/inspector family. The semantic comparison bars do not force a map or depart into a decorative agent dashboard.", ["overview", "top-left", "top-right", "bottom-left", "bottom-right"], True, False),
        ("pass", "Carbon Harbor/Synthetic demo/Work-Story, portfolio, importer, period, search and Demo User remain in canonical order. The full stable rail highlights Finance with Alerts/Insights/Declarations following it. Filter controls, flat ledger, common inspector and bottom annual-scenario context share the shell hierarchy; the bottom is financial scope rather than a shipment journey. The global 2D/map icon is not an asserted functioning camera control.", ["overview", "top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "finance-same-portfolio is implemented as an annual comparison chart and explicit assumptions alongside a separate selected-shipment component ledger. It presents EUR 40m baseline, EUR 34m improved-evidence hypothesis and EUR 6m/15% target, annual 2026 scope, Q2 internal close, price reference, conditional eligible evidence, supported adjustments and high uncertainty. The right inspector's Request finance review and locked approval affordance support review instead of repeating the World map.", ["overview", "top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "The inspector and ledger agree on SHP-026 clinker 18,000 t, Ain Sokhna-to-Barcelona, departed 02 Apr; inspector ETA is planned 12 Apr. Demo Iberia Imports and cement/nitrogen portfolio are repeated consistently. The supplier wording 'Demo Sokhna Cement Co.' retains the canonical Demo Sokhna Cement identity with a company suffix, unlike an unbound renamed party. EUR 1,350,000/90,000/420,000 components and the separate annual 40m/34m hypotheses match the synthetic fixtures; no undisplayed SHP-031/034 fields are assumed.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "Synthetic demo, annual hypothesis and the prominent 'not realised savings' banner visibly distinguish planning from measured performance. The page says current verifier evidence missing, technical validation is insufficient/not accredited verification, and no legal deduction/entitlement is established. Adjustments are not applied, eligibility/domain review is pending and uncertainty is High. Request finance review and Approve plan - Permission required do not depict a purchase or filing; no receipt, autonomous certification or passed permission test is claimed.", ["top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "The comparison is explicitly the same annual 2026 hypothetical portfolio, not the sum of three shipments: EUR 40m versus EUR 34m and EUR 6m (15%) illustrative target, not realised savings. The import-quarter 2026 price reference/no purchase-day repricing, conditional future accredited evidence, adjustments not applied/pending review and high uncertainty are readable. The separate SHP-026 ledger leaves Other costs and Total (incomplete) blank and denies a completed CBAM calculation/full landed cost/payable liability. Current technical validation grants no deduction or legal entitlement. No hidden tab is used to prove an approval or filing gate.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "There is no claimed physical geography to assess on this allowed nonmap finance workspace. The two zero-baseline bars, EUR-million axis and labeled 40m/34m tops encode an annual monetary comparison; the orange 6m/15% difference is semantic and numerically consistent. The ledger/assumptions are flat tables, not geographic placements or spurious port anchors.", ["overview", "top-left", "bottom-left"], False, True),
        ("pass", "Native crops make the annual heading, EUR amounts/units, 6m/15%, not-realised-savings scope banner, same-portfolio caveat, assumptions, uncertainty, incomplete-total qualification and Request finance review readable. Tables/chart labels stay flat and aligned and the permission-required control is legible. Qualifications are substantial visible boxes rather than tiny excuses for dominant misleading figures. No critical panel is clipped; crop-edge splits are viewing-aid boundaries, not artwork clipping.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, False),
    ],
    "alerts-priority": [
        ("pass", "The dense 2D alert queue preserves navy application chrome, fine light text, cyan selected row, copper attention, restrained severity colors, thin flat panel borders and the reference-family shipment inspector. Its flat evidence document and contextual activity are task-based, not a decorative poster or five agent chats.", ["overview", "top-left", "top-right", "bottom-left", "bottom-right"], True, False),
        ("fail", "The Alerts highlight, product identity, Synthetic demo, Work/Story, common queue/inspector hierarchy, search and account are coherent. However the rail jumps directly from Evidence to Alerts, omitting Finance; this differs from the canonical stable navigation and the inspected Shipments/Finance rails. The header also puts Period before Importer, unlike the canonical portfolio/importer/period sequence retained by the other candidates. Repair the shared rail by restoring Finance before Alerts and keep Insights/Declarations after it; put Importer before Period. Preserve the correct Alerts selection and the working queue/evidence layout. The differing World/Alerts pictograms further indicate shell drift but are not a separate preference score.", ["overview", "top-left", "top-right", "bottom-left"], False, True),
        ("pass", "alerts-financial-priority is visibly an impact-sorted exception queue, not a map: 420,000/120,000/80,000 EUR estimates descend, with severity, owner, due date and status columns. Selected SHP-026 verifier evidence missing has actual-route blocked/default-review wording, a flat related supplier document v1/page 2, extracted/technical/missing-verifier stages, activity and explicit Request evidence. Separate SHP-034 customs mismatch and SHP-026 unknown-position alerts are visible.", ["overview", "top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "Selected SHP-026 and its source exhibit agree on clinker 18,000 t, Ain Sokhna-to-Barcelona; the inspector preserves departed 02 Apr and planned ETA 12 Apr. The customs mismatch row is SHP-034 nitrogen fertilisers 5,200 t from Odesa to Sines. Demo Sokhna Cement, Demo Iberia Imports and the cement/nitrogen portfolio match the canon; source version 1/page 2 agrees with the synthetic evidence path. The absence of SHP-031 here is not contradictory.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "Synthetic demo/03 Apr snapshot and 'Illustrative estimate' on each amount are visible. Unknown position/AIS not connected stays separate from departed physical status; the issue does not invent a vessel fix. Extracted facts are explicitly not verified, technical checks explicitly not accredited verification, and verifier evidence remains Missing/Waiting. Actual-emissions route is blocked and the alternative requires domain review; Request evidence is not yet completed. No automatic clearance, official factor, purchase or filing success appears.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "Financial-impact high-to-low sorting is supported by the actual descending EUR estimates, with owners/due/severity. The selected 420,000 exposure is illustrative, not an annual 40m comparison or landed total. Both queue reason and detailed Calculation status distinguish actual-emissions blocked from default route requiring domain review. Source document v1/page 2 and technical-validation-not-accredited text substantiate the request-evidence next step, not legal verification. Neither a successful request nor hidden tab behavior is inferred.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "This full precise 2D alerts workspace makes no geographic placement claim. The priority table spatially orders monetary impacts from high to low; the vertical contextual activity is a semantic time sequence, and the source page is document evidence, not a physical map. Therefore port-coordinate/camera constraints are not imposed on this nongeographic layout.", ["overview", "top-left", "top-right", "bottom-left", "bottom-right"], False, True),
        ("pass", "Native crops make selected SHP-026, 18,000 t, 420,000 EUR, the owner/due/status, actual-blocked/default-review qualifiers and Request evidence genuinely readable. Columns and source-page key fields are flat/aligned; the activity and inspector do not overlap/clamp critical content. Some source-exhibit stamp/footer microtext is pseudo-text, but it is not relied on for page/version, mass, route, authority or next action: those fields are readable in the exhibit and adjacent evidence UI. This bounded artifact-only pass does not verify the source's legal authenticity.", ["top-left", "top-right", "bottom-left", "bottom-right"], False, False),
    ],
}


def evidence_record(evidence_id, file, description, kind="image"):
    return {
        "id": evidence_id, "kind": kind, "locator": file,
        "sha256": by_file[file]["sha256"], "description": description,
    }


reviews = []
for name, image in zip(observations, packet["images"]):
    assert len(observations[name]) == 8
    evidence = []
    for alias, suffix in suffixes:
        evidence.append(evidence_record(
            f"candidate-{alias}", prefix + f"{name}-{suffix}",
            f"{alias} viewing aid for the bound candidate {image['imageId']} / {image['attemptId']}; "
            + ("quality-97 native-size JPEG, no resize; overview may be scaled by the image viewer."
               if alias == "overview" else "lossless 1920x1080 native-pixel quadrant, no resize."),
        ))
    for alias, suffix in suffixes:
        evidence.append(evidence_record(
            f"selected-reference-{alias}", prefix + f"selected-reference-{suffix}",
            "Selected reference image-584fcd3d-d598-4612-9051-598c6b89e387, "
            "attempt-33de47c8-df8f-4af2-a882-b241ddf5a121, original SHA-256 "
            "56389afbf8ed84b97ed14d1c2a362c55e37a47ad94f18a68292f02a4426e6968; "
            f"successfully viewed {alias} aid; aesthetic family only, not canonical geography/state/regulatory authority.",
        ))
    evidence.append(evidence_record(
        "blind-canonical-specification-177", str(CANON.relative_to(PROJECT)),
        "Inspected score-free style, shared synthetic fixtures, fixed ports/routes and the four named first-batch scenarios. Historical nonblind specification-177 was not read.",
        "document",
    ))
    evidence.append(evidence_record(
        "blind-packet-222", str(PACKET.relative_to(PROJECT)),
        "Inspected frozen eight criteria, revision/round/policy identity, exact four candidate bindings and shared selected-reference identity; no prior judgments.",
        "document",
    ))
    results = []
    for check_id, (status, observation, aliases, cite_reference, cite_canon) in zip(criteria, observations[name]):
        evidence_ids = ["generated-image"] + [f"candidate-{alias}" for alias in aliases]
        if cite_reference:
            evidence_ids += [f"selected-reference-{alias}" for alias, _ in suffixes]
        if cite_canon:
            evidence_ids.append("blind-canonical-specification-177")
        results.append({
            "checkId": check_id, "status": status, "observation": observation,
            "evidenceIds": evidence_ids,
        })
    reviews.append({
        "imageId": image["imageId"], "attemptId": image["attemptId"],
        "imageHash": image["imageHash"], "checker": "materials-blind-a4",
        "evidence": evidence, "results": results,
    })

report = {
    "expectedRevision": 222,
    "roundId": "round-6cb83566-c5ec-495c-9b1c-baeb5a9303d2",
    "reviews": reviews,
}
content = (json.dumps(report, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
for filename in ["review.raw.json", "review.json"]:
    (OUTPUT / filename).write_bytes(content)

# Only these derivative files had successful functions.view calls in this run.
confirmed_view_names = [
    "selected-reference", "world-tangier", "shipments-026", "finance-annual", "alerts-priority",
]
successful_calls = [
    {"file": prefix + f"{name}-{suffix}", "tool": "functions.view", "status": "success"}
    for name in confirmed_view_names
    for _, suffix in suffixes
]
assert len(successful_calls) == 25
inspected = {
    "artifacts": inventory["artifacts"],
    "successfulImageCalls": successful_calls,
    "failedImageCalls": [],
    "alternateImageCalls": [],
    "limitations": [
        "All 25 requested image calls returned Viewed image file successfully; no image denial, unsuccessful image call or alternate was needed. This is the reviewer's event record; scripts cannot independently establish tool provenance. Parent must audit real event payloads.",
        "The four candidate originals and selected-reference original were independently SHA-256 and native-dimension verified with installed Pillow, not directly viewed. Each 3840x2160 original was inspected through a same-dimension quality-97 JPEG overview and all four lossless 1920x1080 native-pixel PNG quadrants. Original PNG bytes were not altered.",
        "Overview aids were never resized on disk, but functions.view rendered them smaller; overview layout is not sole evidence for detail/text. Native quadrant calls were readable and supplied the text/detail observations. Crop boundaries are artificial viewing-aid boundaries, not candidate clipping.",
        "The selected reference establishes aesthetic family only. Its older entity captions, approximate geography, decorative grain row and state content do not override the score-free canon.",
        "No fifth current view was inspected, judged, rewritten or inventoried. No nonblind specification, project.json, other reports, generation prompts, repair arguments, human ratings/commentary or session history was used.",
        "Only the score-free canon's relevant style, scene/fixtures/ports/routes and first four named scenarios underpin judgments. Its acceptance/status metadata is not treated as authorization or a human material rating.",
        "Screenshots cannot prove runtime orbit/zoom/reset, clicks, tab contents, keyboard access, permissions, live AIS, legal/accredited verification, business sign-off, executed purchase or filing. Passes assess visible frozen requirements only; none grants approval.",
        "No web facts were researched. Geographic judgment is limited to visible fixed-port/coast relationships and the supplied canonical anchor identities, not surveyed accuracy, recovered camera matrices or mesh coordinates.",
        "Alerts exhibit stamp/footer microtext is not readable semantic source data and was not used as authority. Main page/version/product/mass/route and adjacent qualifications are readable; this noncritical limit does not break the frozen craft requirement.",
        "Packet read attempts initially returned oversized text-output notices; no saved temporary tool-output file was opened. Bounded extraction directly from the permitted blind packet/canon supplied readable criteria, bindings, fixtures and scenarios. These were text-output limitations, not failed image calls.",
        "The local validator schema source was read solely as expressly permitted for schema checks; no guarded recording or state-mutating operation was called.",
    ],
}
(OUTPUT / "inspected-evidence.json").write_text(
    json.dumps(inspected, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
frozen_path = OUTPUT / "frozen-criteria.json"
frozen = json.loads(frozen_path.read_text(encoding="utf-8"))
frozen["maxAttemptsPerVariant"] = 5
frozen["noProgressLimit"] = 3
frozen_path.write_text(json.dumps(frozen, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("Wrote four reviews / 32 observations; report SHA-256:", hashlib.sha256(content).hexdigest())
