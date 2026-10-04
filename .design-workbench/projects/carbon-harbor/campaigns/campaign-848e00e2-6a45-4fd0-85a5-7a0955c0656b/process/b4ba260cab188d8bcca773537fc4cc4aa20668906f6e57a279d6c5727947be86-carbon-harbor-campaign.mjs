import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = "D:\\AMA-Capstone";
const projectId = "carbon-harbor";
const base = path.join(root, ".design-workbench", "projects", projectId);
const extension = path.join(root, ".github", "extensions", "design-workbench");
const scratch = "C:\\Users\\tokubica\\.copilot\\session-state\\8732db78-731a-4321-94fd-3dee64537b69\\files";
const eventsFile = path.join(path.dirname(scratch), "events.jsonl");
const { createWorkbench } = await import(pathToFileURL(path.join(extension, "core.mjs")).href);
const { FoundryProvider } = await import(pathToFileURL(path.join(extension, "foundry.mjs")).href);
const { latestAgentReview, validateAgentReport, agentReviewFinished } = await import(pathToFileURL(path.join(extension, "agent-review.mjs")).href);
const workbench = await createWorkbench({ root, provider: new FoundryProvider({ root }) });
const runFile = promisify(execFile);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = (data) => Buffer.from(`${JSON.stringify(data, null, 2)}\n`);
const authorization = "User requested fifteen derived screens, varied 3D/background/floating/fixed controls and only some full-screen map-hiding workspaces; one independent critic per screen and a complete image/critique/repair history. User clarification: 'zvyšuji limit na 25 včetně těch to už byly (ale pozor, máme teď v zadání víc screenů než 5) a tolerovat budeme 4 po sobě jdoucí kola bez zlepšení (pak už zastavit)'. This is paid design authorization only, not material, framework or software approval.";
const approvedImageId = "image-584fcd3d-d598-4612-9051-598c6b89e387";
const approvedImageHash = "56389afbf8ed84b97ed14d1c2a362c55e37a47ad94f18a68292f02a4426e6968";
const originalRoundId = "round-6cb83566-c5ec-495c-9b1c-baeb5a9303d2";
const definitions = [
    ["world-port-angle", "Tangier: selected port and regional orbit", "Locate the planned fertiliser flow and its evidence ownership without confusing physical shipment status with compliance.", "Spatial background: western regional orbit, fixed shipment list, floating installation card and port inspector; visible reset/orbit/zoom.", "CEO understands the network; CFO sees exposure context; CIO sees supplier ownership; CTO sees stable entity selection."],
    ["shipment-tracking-declaration", "Shipment 026: tracking and declaration linkage", "Follow the shipment from supplier evidence through the annual draft while keeping unknown physical position explicit.", "Spatial route background, fixed shipment register and right inspector, floating declaration readiness card and bottom transport strip.", "CFO sees illustrative cost components; CIO sees operational ownership; CTO sees separate physical/compliance states; CEO sees controlled progress."],
    ["finance-same-portfolio", "Finance: same-portfolio exposure and review", "Make the annual EUR40m to EUR34m hypothesis and the conditional EUR6m/15% target decision-ready without inventing realised savings.", "Focused full-width map-free analytical workspace, linear comparison chart, assumptions and component ledger, fixed finance-review inspector.", "CFO decides evidence investment and forecast review; CEO sees the value hypothesis; CIO sees evidence dependencies; CTO sees reproducible assumptions."],
    ["alerts-financial-priority", "Alerts: impact-prioritised work queue", "Turn exposure-linked exceptions into an owned next action; do not silently clear the missing verifier or customs exceptions.", "Focused map-free work queue; fixed impact-ranked table and inspector; compact related-evidence and contextual activity panels.", "CFO prioritises EUR impact; CIO assigns and follows exceptions; CTO sees actual/default gate distinctions; CEO sees actionable risk control."],
    ["insights-source-and-rule-impact", "Insights: euro-to-source revision impact", "Explain how a source or methodology revision affects decisions while preserving original records and approval boundaries.", "Focused map-free analysis: semantic evidence path, flat source page, input/version comparison and impact inspector.", "CFO can inspect assumptions behind exposure; CTO can defend provenance and reproducibility; CIO controls revision review; CEO sees trustworthy decisions."],
    ["world-approved-overview", "Portfolio: five-port executive atlas", "Orient the executive in the importer network and the evidence-quality bottleneck before entering a single shipment.", "Broad spatial background with all five canonical ports; fixed compact portfolio KPIs and left register; one floating selected-shipment evidence card; right overview inspector.", "CEO understands scope and the next decision; CFO distinguishes annual hypotheses from sample shipment exposure; CIO sees exceptions/owners; CTO sees traceable entities."],
    ["world-reverse-installation", "Installation: supplier evidence and request", "Make the missing accredited verifier evidence at Demo Sokhna Cement actionable, with a named owner and unexecuted supplier request.", "Close reverse installation camera over a Gulf-connected working port; floating supplier/installation evidence card; fixed completeness list and inspector; short request-status tray.", "CIO decides who requests what; CFO understands why the actual route is blocked; CTO sees provenance versus accreditation; CEO sees a controllable supply-chain bottleneck."],
    ["document-provenance-review", "Document: original, extraction and correction", "Show exactly where an extracted fact came from and how a human reviews a correction without overwriting the original.", "Focused full-width map-free document desk: synthetic original page 2 next to aligned extracted fields; source highlight; fixed provenance/review inspector; compact audit drawer.", "CTO sees field/page/version lineage; CIO sees review ownership; CFO sees input reliability; CEO sees a credible assisted-workflow example rather than a chatbot."],
    ["calculation-customs-comparison", "Calculation and customs: explicit gates", "Explain why calculation and reconciliation need review, keep actual/default eligibility distinct, and expose the mismatch resolution path.", "Quiet selected-route 3D background remains visible around two floating flat calculation/customs panels; fixed revision inspector and bottom stage strip. Documents/tables are never perspective-warped.", "CTO defends deterministic units and versioned methodology; CIO resolves mismatches; CFO sees uncertainty before forecast approval; CEO sees controlled end-to-end movement."],
    ["declaration-audit-gate", "Declaration: readiness, sign-off and receipt", "Prepare the annual draft and evidence pack while demonstrating that approval authority and an external acknowledgement are separate.", "Visible subdued atlas context with a fixed readiness/evidence-pack panel; floating sign-off gate; right draft-revision inspector; bottom simulated submission-state strip.", "CEO sees governed filing readiness; CFO sees blocked exposure; CIO sees authorised review and recovery ownership; CTO sees revision-bound permission and idempotent outcome handling."],
    ["story-exposure-to-control", "Story: exposure to business control", "Provide the executive narrative from exposure and missing evidence to conditional value and controlled next steps in the same application.", "Spatial overview background, restrained floating one-claim story card, six chapter controls in the fixed bottom shell, contextual inspector and visible escape-to-work action.", "CEO understands the customer decision; CFO sees the same-portfolio value target; CIO sees ownership/adoption; CTO sees that story navigation never performs business transactions."],
    ["technical-process-trace", "Trace: five responsibilities, one journey", "Demonstrate typed deterministic tool use, permissions, correlation and recovery for one synthetic shipment without five chat windows.", "Selected shipment/route spatial context remains visible; floating flat process trace and fixed right tool/permission inspector; bottom source-to-receipt stage controls.", "CTO can inspect bounded agent/tool responsibilities; CIO sees observability and recovery; CFO sees gated finance responsibility; CEO sees explainable automation rather than agent theatre."],
    ["states-and-recovery", "Recovery: missing, stale, denied and unknown", "Make unsafe and partial states explicit, with safe operator actions instead of green fallback or blind resubmission.", "Six floating component-state examples over a quiet visible spatial background; fixed recovery guidance inspector; shared header/rail and bottom operator context.", "CIO can recover operations; CTO can explain safe retries/authority; CFO sees unresolved decision risk; CEO sees failure control rather than a polished happy path."],
    ["accessible-table-reduced-motion", "Accessible work: complete nonspatial alternative", "Prove the design includes an equivalent task path for keyboard/nonspatial/reduced-motion work without claiming that concept art proves functioning accessibility.", "Focused full-width map-free shipment table; visible keyboard focus and text statuses; readable responsive inspector; reduced-motion control and source links. This is the intentional 2D alternative.", "CIO sees inclusive adoption; CTO sees interaction equivalence; CFO can perform review without a map; CEO sees a usable product beyond a demo animation."],
    ["route-simulation-keyframes", "Simulation: route keyframes, pause and exit", "Explain illustrative transport movement without inventing observed AIS or changing operational facts.", "Visible spatial route background with three floating simulation keyframe cards at t=0, t=1 and paused t=2; fixed simulation legend, pause/exit controls and unchanged shipment inspector.", "CEO sees clear visual explanation; CTO sees simulation separated from current state; CIO retains operator control; CFO is not misled by invented operational progress."],
];
let shell = "One coherent Carbon Harbor application, not a poster, slide or chatbot. Native 3840x2160 PNG concept art, same premium navy/cyan/copper family as the sole selected visual reference. Header left-to-right: Carbon Harbor / Synthetic demo / Work-Story; Portfolio Cement & nitrogen fertilisers; Importer Demo Iberia Imports; Period Q2 2026; Search; Demo User. Q2 is an internal close, not a legal quarterly declaration. Stable ten-row navigation: World, Shipments, Installations, Documents, Trade, Evidence, Finance, Alerts, Insights, Declarations. Settings and Help are secondary. One named workspace is active. Make labels and primary actions legible, flat and aligned, with text status and restrained icons.";
const truth = "Snapshot 03 Apr 2026. SHP-026: Demo Sokhna Cement / installation-demo-sokhna; 18,000 t clinker; loading Ain Sokhna, destination Barcelona; departed 02 Apr; ETA planned 12 Apr; position unknown, AIS not connected. SHP-031: 6,000 t nitrogen fertilisers; Tangier to Sines; departure planned 08 Apr and ETA planned 15 Apr; not departed. SHP-034: 5,200 t nitrogen fertilisers; Odesa to Sines; planned; classification pending; customs mass-mismatch example under review; no invented dates or discrepancy amount. Source is Demo supplier document v1 / page 2. Extracted and technically validated are NOT accredited verification. Actual route is blocked by missing verifier evidence; default route requires domain review. Calculation pending. Annual declaration 2026 draft v3, sign-off not granted, simulated connector, no receipt. Separate finance approval from declarant sign-off; no executed 2026 purchase, autonomous filing, official factor, legal certification, measured savings or real AIS fix. Annual EUR40m / EUR34m / EUR6m / 15% is a separate synthetic same-portfolio hypothesis, not the three sample shipments' sum. Eligible accredited evidence is a conditional future assumption. Supported adjustments are not applied; eligibility/evidence require domain review. SHP-026 optional illustrative components: goods EUR1.35m, freight EUR90k, CBAM planning EUR420k; other costs missing, so no full landed total.";
const details = [
    "", "", "", "", "",
    "Keep Sines on Portugal's Atlantic coast, Barcelona on Spain's Mediterranean coast, Tangier in Morocco across the strait, Odesa on Ukraine's Black Sea coast, Ain Sokhna on Egypt's western Gulf of Suez shore. Suez is the southern canal endpoint; Port Said the northern Mediterranean endpoint. Working ports touch continuous water; routes are schematic connections on water, not observed tracks. The illustrative vessel is not a known live position. Sines heritage is low castle walls, not a tall keep. Leave enough scene exposed to understand the network. Present the three example shipments, missing verifier evidence and an explicit Inspect shipment next step; do not fabricate verified-data coverage. Any annual target card is visibly Hypothetical annual target.",
    "Installations is active, Demo Sokhna Cement selected. Show the same low industrial geometry from another camera angle, not a different factory or coast. A visible quay/berth joins continuous blue Gulf water; no isolated blue puddle or inland ship. The floating card separates Supplier, Installation and Loading port. Evidence completeness is a list of named states, not an invented accredited score. Document v1/page2 present, extraction recorded, technical checks recorded, accredited verifier evidence missing, actual route blocked. Owner may be a clearly synthetic role: Supplier evidence reviewer. Request evidence is a proposed next action, not already sent. Request status: Not sent.",
    "Documents is active. A synthetic original document is prominently labelled Synthetic supplier exhibit, v1, page2. Readable rows include Supplier Demo Sokhna Cement, product Clinker, goods mass 18,000 t, installation link, verifier evidence Missing. Source highlights connect to a flat extracted-facts table with field, value, source page and review state. Confidence/technical checks are not accredited verification. Keep original v1 retained; show Proposed correction / review required, no fabricated completed correction. Primary next action Request review. No gratuitous geographic miniature on this focused document desk.",
    "Evidence is active, SHP-026 selected. Actual route: blocked, verifier evidence missing. Default route: methodology/factor pending domain review, not an automatic fallback. Readable unit chain uses goods mass [t], embedded-emission input [tCO2e/t], result [tCO2e] pending; no invented numerical factor or authoritative liability. Source v1/page2 and Demo rule v2 are identifiable; v3 is only a proposed simulation requiring review. Side-by-side customs and shipment records show product, origin, mass, period and linkage. SHP-026's linked line needs review; a distinct SHP-034 example has 5,200 t nitrogen fertilisers and mass mismatch with conflicting customs value unspecified. Never claim SHP-026 has SHP-034's mismatch. Proposed mismatch resolution is a human-reviewed correction, not silent overwrite. Keep the geographic route context visible behind/around the flat work panels.",
    "Declarations is active. Annual declaration 2026 / draft v3, exact revision, legal importer Demo Iberia Imports and EORI not supplied, unresolved shipment lines, missing verifier evidence, calculation pending and customs review. Evidence pack preparation is inspectable and not labelled legally verified. Request authorised sign-off is separate from finance review and remains ungranted. Submit is disabled without approved exact revision. Simulated connector; current receipt None. A small labelled submission component-state example distinguishes Denied, Outcome unknown (reconcile before retry) and Acknowledged only as hypothetical UI states, not current real receipt. No actual filing or green complete badge.",
    "Story is visibly selected in the common Work/Story control, World workspace active. Six distinct chapter controls: Exposure, Cause, Repair, Value, Control, Trust. Use one current claim such as 'Missing evidence blocks a trusted forecast'. Keep the annual EUR6m/15% target explicitly hypothetical/conditional, not achieved. Show a concise owned next step Request evidence and a clear Exit story / Explore freely control. Story navigation restores context only and does not approve, purchase, file or roll back records. Any 70% declaration-effort reduction is an assignment target with measurement pending, not a measured prototype result.",
    "Evidence is active. Synthetic trace for SHP-026 with a visible correlation identifier DEMO-TRACE-026. Five logical responsibilities in one process: Supplier data, Emissions calculation, Customs reconciliation, Certificate strategy, Declaration filing. Readable typed tool/status rows can show extract_fields (synthetic, recorded); technical_validate (recorded, not accredited); calculate_emissions (blocked, missing verifier/domain inputs); reconcile_customs (needs review); propose_forecast (hypothesis, finance review required); submit_declaration (denied, sign-off missing). Do not show all steps green or invent executed transactions. Inspector has tool input/output shape, correlation, synthetic timing label, permission required and safe recovery. No chain-of-thought or five chat windows. The trace keeps its selected-shipment spatial context.",
    "Declarations is active. Prominent 'Component-state examples / Synthetic demo' heading, not a claim that six failures happened simultaneously to the live fixture. Six clearly separated states: Empty (no eligible evidence), Loading (cancel/wait), Stale source (refresh and review), Permission denied (request authorised reviewer), Partial completion (resume known completed stages), Submission outcome unknown (reconcile acknowledgement before any retry). Each has one safe next action and text/icon status. No green success-shaped fallback, automatic approval or Retry blindly button. Keep a small quiet atlas context visible outside these floating components.",
    "Shipments is active at a proposed responsive 1440x900 design viewport rendered as native 3840x2160 reference art; do not fake a browser screenshot pixel-size claim. Fully nonspatial workflow with a readable shipment table, selected SHP-026 row, obvious high-contrast keyboard focus around one actual control, text statuses and a Reduced motion control labelled On. The inspector shows source/evidence/declaration links, unknown position, missing verifier, calculation pending and ungranted sign-off; responsive groups retain all key information without tiny text. No camera-only operation or forced map. This is design intent, not proof of tested keyboard/contrast behaviour.",
    "Shipments is active and Simulation is visibly selected, with a dominant 'Illustrative route simulation - not AIS' qualification. Three explicit keyframes t=0, t=1, t=2 paused use the same ship model, geometry, route and canonical coast; they represent illustrative simulation seconds, not actual progress dates or observed fixes. Pause and Exit simulation controls remain visible, as do Current/History/Simulation. The fixed inspector still says SHP-026 position Unknown / AIS not connected; compliance/evidence/annual-draft state is unchanged. Sea route via Gulf of Suez, Suez canal, Port Said and Mediterranean to Barcelona, or transparently schematic. Never move an actual vessel or present simulated arrival as an operational event.",
];

let scope = { specificationRevision: 177, originalSpecificationRevision: 177, scenarioCount: 15,
    inventoryName: "terminal-reference-inventory.json" };
let configured = false;
let configurationHash = null;

export function configureScope(input) {
    if (configured) {
        assert.equal(configurationHash, hash(json(input)), "A resumed workflow must retain its original scope configuration.");
        return structuredClone(scope);
    }
    assert(Number.isInteger(input.specificationRevision) && input.specificationRevision >= 177);
    assert(Number.isInteger(input.scenarioCount) && input.scenarioCount > 15 && input.scenarioCount <= 100);
    assert.equal(input.definitions.length, input.details.length);
    assert.equal(definitions.length + input.definitions.length, input.scenarioCount);
    const ids = new Set(definitions.map((entry) => entry[0]));
    for (const entry of input.definitions) {
        assert.equal(entry.length, 5);
        assert(!ids.has(entry[0]), "Additional scope cannot redefine an existing scenario.");
        ids.add(entry[0]);
    }
    assert(typeof input.shell === "string" && input.shell.length > 100);
    definitions.push(...structuredClone(input.definitions));
    details.push(...input.details);
    shell = input.shell;
    scope = { ...scope, ...structuredClone(input) };
    configurationHash = hash(json(input));
    configured = true;
    return structuredClone(scope);
}

async function immutable(file, bytes) {
    try {
        await writeFile(file, bytes, { flag: "wx" });
    } catch (error) {
        if (error.code !== "EEXIST") throw error;
        assert.equal(hash(await readFile(file)), hash(bytes), `Immutable artifact conflict: ${file}`);
    }
}

export async function state() { return workbench.getState(projectId); }

export async function initialize() {
    let project = await state();
    assert.equal(project.phase, "materials");
    assert.equal(project.specificationRevision, 177);
    assert(project.approvedDirectionIds.includes(approvedImageId));
    assert.equal(project.approvedMaterialIds.length, 0, "Do not extend after material approval.");
    if (!project.materialCampaign) {
        assert.equal(project.rounds.at(-1).id, originalRoundId);
        if (project.rounds.at(-1).agentReview.maxAttemptsPerVariant !== 25
            || project.rounds.at(-1).agentReview.noProgressLimit !== 4) {
            project = await workbench.amendAgentReviewBudget(projectId, {
                expectedRevision: project.revision, roundId: originalRoundId,
                maxAttemptsPerVariant: 25, noProgressLimit: 4, authorization,
            });
        }
        const first = project.rounds.at(-1);
        project = await workbench.authorizeMaterialCampaign(projectId, {
            expectedRevision: project.revision, title: "Carbon Harbor - 15 numbered reference screens",
            authorization, maxAttemptsPerVariant: 25, noProgressLimit: 4,
            scenarios: definitions.map(([scenarioId, title, purpose, composition, executiveDecisions], index) => ({
                scenarioId, title, purpose, composition, executiveDecisions,
                ...(index < 5 ? { imageId: first.variants[index].id } : {}),
            })),
        });
    }
    assert.equal(project.materialCampaign.scenarios.length, 15);
    assert.equal(project.materialCampaign.maxAttemptsPerVariant, 25);
    assert.equal(project.materialCampaign.noProgressLimit, 4);
    const directory = path.join(base, "campaigns", project.materialCampaign.id);
    const businessContext = {
        scope: "Agent-authored evidence brief derived from the original assigned case; not human acceptance or measured outcomes.",
        case: "Agentic CBAM compliance for a Lisbon-based cement/clinker and nitrogen-fertiliser importer across Portugal/Spain, CFO executive sponsor.",
        journey: "Supplier installation evidence -> deterministic versioned calculation -> customs reconciliation -> certificate forecast and finance review -> annual declaration draft -> separate authorised sign-off -> explicitly simulated submission/receipt.",
        responsibilities: ["Supplier Data: request/validate/score/escalate, no accreditation by AI", "Emissions Calculation: deterministic typed versioned tool, no LLM arithmetic", "Customs Reconciliation: inspect matches/conflicts, no silent correction", "Certificate Strategy: forecast/propose; finance approves", "Declaration Filing: prepare and submit only after exact-revision authorised sign-off"],
        hypothesesNotResults: ["70% declaration-effort reduction, measurement pending", "10-15% certificate-cost target, same portfolio/price/rule assumptions", "EUR40m annual exposure and EUR4-6m improvement are supplied scenario economics", "Zero penalties is an operational target, not a legal guarantee"],
        executiveCoverage: "CEO: problem, value, next decision. CFO: exposure/assumptions/cash and finance authority. CIO: ownership, adoption, governed workflow, recovery. CTO: trusted provenance, deterministic tools, versioning, permissions and observable failure.",
        scopeBoundary: "Judge each image for its named task and the whole inventory for complete coverage. Do not demand every agent, metric or executive card on every screen. Do not replace business-purpose critique with cosmetic taste; exact visible facts, readable primary controls and trustworthy status still matter.",
        userAuthorization: authorization,
        artworkBoundary: "Concept references do not prove running controls, accessible behaviour, legal eligibility, savings, mesh geometry, performance or software acceptance.",
    };
    await immutable(path.join(directory, "business-context.json"), json(businessContext));
    return { projectId, campaignId: project.materialCampaign.id, revision: project.revision, scenarios: project.materialCampaign.scenarios };
}

function assertCampaign(project) {
    assert.equal(project.phase, "materials");
    assert.equal(project.specificationRevision, scope.specificationRevision);
    assert.equal(project.materialCampaign?.specificationRevision, scope.originalSpecificationRevision);
    assert.equal(project.materialCampaign?.scenarios.length, scope.scenarioCount);
    assert.equal(project.approvedMaterialIds.length, 0);
    assert(!Object.keys(project.feedbackDrafts).some((id) => project.rounds.find((round) => round.id === id)?.campaignId === project.materialCampaign.id),
        "Human feedback editing takes priority over automated image replacement.");
    assert(!project.feedback.some((entry) => project.rounds.find((round) => round.id === entry.roundId)?.campaignId === project.materialCampaign.id),
        "Human submitted feedback takes priority over campaign continuation.");
}

export async function preparePacket(imageId, purpose = "iteration") {
    const project = await state();
    assertCampaign(project);
    const round = project.rounds.find((entry) => entry.variants.some((variant) => variant.id === imageId));
    assert(round?.campaignId === project.materialCampaign.id);
    const variant = round.variants.find((entry) => entry.id === imageId);
    let packet = await workbench.getAgentReviewPacket(projectId, { roundId: round.id, imageIds: [imageId] });
    const scenario = project.materialCampaign.scenarios.find((entry) => entry.scenarioId === variant.scenarioId);
    const directory = path.join(base, "campaigns", project.materialCampaign.id, "reviews",
        `${scenario.scenarioId}-${variant.successfulAttemptId}-${purpose}`);
    await mkdir(directory, { recursive: true });
    const originalPacket = path.join(directory, "verified-packet.json");
    let saved;
    try { saved = JSON.parse(await readFile(originalPacket, "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
    if (saved) {
        assert.equal(saved.images[0].attemptId, packet.images[0].attemptId);
        assert.equal(saved.images[0].imageHash, packet.images[0].imageHash);
        packet = saved;
    }
    let provenance;
    try { provenance = JSON.parse(await readFile(path.join(directory, "provenance.json"), "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
    const eventStartOffset = provenance?.eventStartOffset ?? Math.max(0, (await stat(eventsFile)).size - 65536);
    await immutable(originalPacket, json(packet));
    const specification = structuredClone(packet.specification);
    delete specification.scene.direction.humanScore;
    delete specification.scene.resolvedContradictions;
    specification.styleGuide = specification.styleGuide.replace(/## Authority and scope\n[\s\S]*?(?=## Visual language)/, "")
        .replace(/## Known reference inconsistencies\n[\s\S]*?(?=\n## |$)/, "");
    const canonFile = path.join(directory, "score-free-canon.json");
    await immutable(canonFile, json(specification));
    const inspectFiles = [
        { role: "candidate", file: packet.images[0].file, imageHash: packet.images[0].imageHash },
        ...packet.images[0].references.map((reference, index) => ({ role: `reference-${index + 1}`, file: reference.file, imageHash: reference.imageHash })),
    ];
    assert(inspectFiles.some((entry) => entry.imageHash === approvedImageHash));
    const script = path.join(scratch, "carbon-harbor-campaign-images.py");
    const { stdout } = await runFile("python", [script, "review", directory, JSON.stringify(inspectFiles)], { maxBuffer: 1024 * 1024 });
    const derivatives = JSON.parse(stdout);
    const businessFile = scope.businessContextFile ?? path.join(base, "campaigns", project.materialCampaign.id, "business-context.json");
    const blind = {
        projectId, roundId: round.id, policyHash: packet.policyHash, purpose,
        image: { ...packet.images[0], derivatives: derivatives.filter((entry) => entry.role === "candidate") },
        references: derivatives.filter((entry) => entry.role !== "candidate"),
        criteria: packet.criteria, scenario, canonicalScenario: specification.scenarios.find((entry) => entry.id === scenario.scenarioId),
        evidence: [
            { id: "score-free-canon", kind: "document", locator: canonFile, sha256: hash(await readFile(canonFile)), description: "Score-free canonical fixtures/style/scenarios, not a generation prompt." },
            { id: "business-purpose", kind: "document", locator: businessFile, sha256: hash(await readFile(businessFile)), description: "Original business purpose, executive decisions, autonomy boundaries and current user-authorized design scope." },
        ],
        inspectionRequirement: "Use actual successful functions.view calls on the native-dimension JPEG overview and four native-pixel PNG quadrants for the candidate and selected reference. Derivatives preserve geometry and have exact source/output hashes; do not infer content from filenames. Do not read generation prompts, previous critiques or human preference scores. Judge the frozen criteria with the named business purpose primary. Missing inspectable evidence is blocked, not a pass. Cite only genuinely inspected local evidence. Do not claim concept art proves functioning controls.",
    };
    await immutable(path.join(directory, "blind-packet.json"), json(blind));
    await immutable(path.join(directory, "provenance.json"), json({
        sourcePacketSha256: hash(await readFile(originalPacket)), canonSha256: hash(await readFile(canonFile)),
        blindPacketSha256: hash(await readFile(path.join(directory, "blind-packet.json"))),
        eventStartOffset,
        redactions: ["human preference scores", "builder reconciliation commentary", "generation prompts", "prior critique scores"],
        imageId, attemptId: variant.successfulAttemptId, imageHash: variant.sha256, scenarioId: scenario.scenarioId,
    }));
    return { directory, packetFile: path.join(directory, "blind-packet.json"), imageId, attemptId: variant.successfulAttemptId,
        scenarioId: scenario.scenarioId, title: scenario.title, purpose, eventStartOffset };
}

export async function auditAndRecord(job, result, reviewerLabel, workflowRunId) {
    assert(result?.review && typeof result.businessAssessment === "string" && Array.isArray(result.repairRecommendations), "Critic returned no valid findings.");
    const packet = JSON.parse(await readFile(job.packetFile, "utf8"));
    assert.equal(result.review.imageId, packet.image.imageId);
    assert.equal(result.review.attemptId, packet.image.attemptId);
    assert.equal(result.review.imageHash, packet.image.imageHash);
    const report = { ...result.review, checker: reviewerLabel };
    const project = await state();
    assertCampaign(project);
    const round = project.rounds.find((entry) => entry.id === packet.roundId);
    assert.equal(round.agentReview.policyHash, packet.policyHash, "Do not record across a policy amendment.");
    const variant = round.variants.find((entry) => entry.id === report.imageId);
    assert.equal(variant.successfulAttemptId, report.attemptId);
    assert.equal(variant.sha256, report.imageHash);
    validateAgentReport(report, round.agentReview);
    const permitted = new Map([...packet.evidence,
        ...packet.image.derivatives.map((entry) => ({ ...entry, locator: entry.file, kind: "image" })),
        ...packet.references.map((entry) => ({ ...entry, locator: entry.file, kind: "image" }))].map((entry) => [path.resolve(entry.locator), entry]));
    for (const item of report.evidence ?? []) {
        const source = permitted.get(path.resolve(item.locator));
        assert(source, `Evidence outside the explicit blind packet: ${item.locator}`);
        assert.equal(item.id, source.id);
        assert.equal(item.kind, source.kind);
        assert.equal(hash(await readFile(item.locator)), item.sha256);
        assert.equal(source.sha256, item.sha256);
    }
    assert.equal(hash(await readFile(packet.image.file)), report.imageHash);
    const requestedImages = [...packet.image.derivatives, ...packet.references];
    for (const image of requestedImages) assert.equal(hash(await readFile(image.file)), image.sha256);
    const expectedFiles = new Set(requestedImages.map((entry) => path.resolve(entry.file)));
    const starts = new Map();
    const views = new Map();
    const lines = createInterface({ input: createReadStream(eventsFile, { start: job.eventStartOffset }), crlfDelay: Infinity });
    let skipPartialLine = job.eventStartOffset > 0;
    for await (const line of lines) {
        if (skipPartialLine) { skipPartialLine = false; continue; }
        if (!line.includes("tool.execution_")) continue;
        const event = JSON.parse(line);
        const data = event.data;
        if (event.type === "tool.execution_start" && data.toolName === "view" && data.arguments?.path
            && expectedFiles.has(path.resolve(data.arguments.path))) {
            starts.set(data.toolCallId, { file: path.resolve(data.arguments.path), startEventId: event.id,
                parentToolCallId: data.parentToolCallId ?? null });
        }
        if (event.type === "tool.execution_complete" && starts.has(data.toolCallId) && data.success
            && data.result?.binaryResultsForLlm && data.result.content === "Viewed image file successfully.") {
            const start = starts.get(data.toolCallId);
            views.set(start.file, { ...start, toolCallId: data.toolCallId, completionEventId: event.id,
                timestamp: event.timestamp, success: true, multimodalPayloadPresent: true });
        }
    }
    const missing = [...expectedFiles].filter((file) => !views.has(file));
    if (missing.length) {
        await immutable(path.join(job.directory, "audit-blocker.json"), json({ workflowRunId, reviewerLabel,
            reason: "Missing actual successful multimodal image-tool events. Do not treat self-reported inspection as proof.",
            missing, observed: [...views.values()] }));
        throw new Error(`Independent review audit blocked: ${missing.length} required image inspections lack actual successful tool events.`);
    }
    const parents = new Set([...views.values()].map((entry) => entry.parentToolCallId));
    assert.equal(parents.size, 1, "All candidate/reference inspections must belong to one fresh critic context.");
    assert(!parents.has(null), "Independent critic identity must be present in actual tool events.");
    const findingsFile = path.join(job.directory, "critic-result.json");
    await immutable(findingsFile, json({ ...result, review: report, reviewerLabel, workflowRunId }));
    await immutable(path.join(job.directory, "review-tool-audit.json"), json({
        workflowRunId, reviewerLabel, eventsFile, eventStartOffset: job.eventStartOffset, actualImageCalls: [...views.values()],
        binding: { imageId: report.imageId, attemptId: report.attemptId, imageHash: report.imageHash, policyHash: packet.policyHash },
        criticResultSha256: hash(await readFile(findingsFile)),
        inspectedArtifactHashes: requestedImages.map(({ file, sha256, sourceImageHash }) => ({ file, sha256, sourceImageHash })),
    }));
    if (job.purpose === "coverage") {
        return { imageId: report.imageId, supplemental: true, failures: report.results.filter((entry) => entry.status !== "pass"),
            file: findingsFile, businessAssessment: result.businessAssessment };
    }
    const existing = latestAgentReview(variant);
    if (existing) {
        assert.deepEqual(existing.results, report.results, "Do not replace or reinterpret immutable iteration findings.");
        return { imageId: report.imageId, alreadyRecorded: true, reviewStatus: variant.reviewStatus };
    }
    const after = await workbench.recordAgentReview(projectId, { expectedRevision: project.revision, roundId: round.id, reviews: [report] });
    const updated = after.rounds.find((entry) => entry.id === round.id).variants.find((entry) => entry.id === report.imageId);
    return { imageId: report.imageId, revision: after.revision, reviewStatus: updated.reviewStatus, noProgress: updated.noProgress,
        attemptsUsed: updated.attempts.length, failures: report.results.filter((entry) => entry.status !== "pass"), file: findingsFile };
}

export async function prepareRepairs() {
    const project = await state();
    assertCampaign(project);
    const round = project.rounds.at(-1);
    assert.equal(round.campaignId, project.materialCampaign.id);
    const repairs = round.variants.filter((variant) => variant.reviewStatus === "needs-repair").map((variant) => {
        const review = latestAgentReview(variant);
        assert(review && review.verdict === "needs-repair");
        const failures = review.results.filter((entry) => entry.status === "fail");
        const index = definitions.findIndex((entry) => entry[0] === variant.scenarioId);
        const scenario = project.materialCampaign.scenarios[index];
        assert(index >= 0 && variant.attempts.length < 25 && (variant.noProgress ?? 0) < 4);
        const initial = variant.userRevisionPrompt ?? variant.attempts[0].prompt;
        const prompt = `${shell}\n\nTARGETED REPAIR OF THE SAME NAMED SCENARIO, preserving every currently passing requirement, shared fixtures, selected reference, lighting, composition and task purpose. Do not introduce an unrelated world or dashboard.\nBUSINESS PURPOSE: ${scenario.purpose}\nCOMPOSITION: ${scenario.composition}\nEXECUTIVE DECISIONS: ${scenario.executiveDecisions}\n\nREPAIR THESE OBSERVED DEFECTS:\n${failures.map((entry) => `${entry.checkId}: ${entry.observation}`).join("\n")}\n\n${truth}\n\n${details[index]}\n\nORIGINAL SCENARIO REQUIREMENTS:\n${initial}\n\nBefore rendering, verify exact critical values and readable shared controls, truthful states and a clear next action. Replace erroneous glyphs with correct ordinary UI text; keep chart/document/table geometry flat and legible.`;
        assert(prompt.length <= 32000, "Prompt grew beyond the bounded original-template repair size.");
        return { imageId: variant.id, reviewId: review.id, addresses: failures.map((entry) => entry.checkId), prompt,
            rationale: `User-directed campaign repair from exact inspected attempt ${review.attemptId}. Preserve the original business purpose, all passing frozen criteria and known facts. Correct the recorded failure; previous attempt and no-progress counters remain unchanged.` };
    });
    if (!repairs.length) return { roundId: round.id, prepared: [] };
    const after = await workbench.prepareImageRepairs(projectId, { expectedRevision: project.revision, roundId: round.id, repairs });
    return { roundId: round.id, revision: after.revision, prepared: repairs.map((entry) => entry.imageId) };
}

export async function reassessExisting(workflowRunId) {
    const project = await state();
    assertCampaign(project);
    if (project.materialCampaign.reassessment) {
        return { reassessmentId: project.materialCampaign.reassessment.id, revision: project.revision, alreadyRecorded: true };
    }
    const round = project.rounds.find((entry) => entry.id === originalRoundId);
    const sources = [];
    const reports = [];
    const criticParents = new Set();
    for (const variant of round.variants) {
        const directory = path.join(base, "campaigns", project.materialCampaign.id, "reviews",
            `${variant.scenarioId}-${variant.successfulAttemptId}-coverage`);
        const file = path.join(directory, "critic-result.json");
        const bytes = await readFile(file);
        const critic = JSON.parse(bytes);
        const audit = JSON.parse(await readFile(path.join(directory, "review-tool-audit.json"), "utf8"));
        assert.equal(audit.criticResultSha256, hash(bytes));
        assert.equal(audit.actualImageCalls.length, 10);
        const parents = new Set(audit.actualImageCalls.map((entry) => entry.parentToolCallId));
        assert.equal(parents.size, 1);
        assert(!parents.has(null));
        const parentId = [...parents][0];
        assert(!criticParents.has(parentId), "Each screen needs its own independent critic context.");
        criticParents.add(parentId);
        assert.equal(audit.binding.policyHash, round.agentReview.policyHash);
        assert.equal(critic.review.attemptId, variant.successfulAttemptId);
        assert.equal(critic.review.imageHash, variant.sha256);
        reports.push(critic.review);
        sources.push({ imageId: variant.id, file, sha256: hash(bytes), reviewerLabel: critic.reviewerLabel,
            parentToolCallId: parentId, workflowRunId: critic.workflowRunId });
    }
    await immutable(path.join(base, "campaigns", project.materialCampaign.id, "reassessment-provenance.json"),
        json({ workflowRunId, originalPolicyHash: round.agentReview.policyHash, sources,
            authority: "User-directed expanded business review; new scoped findings, not replaced historical reports or reset budgets." }));
    const after = await workbench.reassessMaterialCampaign(projectId, { expectedRevision: project.revision, roundId: round.id, reviews: reports });
    return { reassessmentId: after.materialCampaign.reassessment.id, revision: after.revision, alreadyRecorded: false };
}

export async function freezeProcessSources(workflowRunId, workflowSource) {
    const project = await state();
    assertCampaign(project);
    const directory = path.join(base, "campaigns", project.materialCampaign.id, "process");
    await mkdir(directory, { recursive: true });
    const sources = [];
    const inputs = ["carbon-harbor-campaign.mjs", "carbon-harbor-campaign-images.py"].map((name) => ({
        name, bytes: readFile(path.join(scratch, name)),
    }));
    if (scope.configurationFile) inputs.push({ name: path.basename(scope.configurationFile), bytes: readFile(scope.configurationFile) });
    if (scope.configurationArtifact) inputs.push({ name: path.basename(scope.configurationArtifact), bytes: readFile(scope.configurationArtifact) });
    for (const file of scope.additionalSourceFiles ?? []) {
        inputs.push({ name: path.basename(file), bytes: readFile(file) });
    }
    for (const name of ["core.mjs", "agent-review.mjs", "foundry.mjs", "schemas.mjs"]) {
        inputs.push({ name, bytes: readFile(path.join(extension, name)) });
    }
    assert(typeof workflowSource === "string" && workflowSource.includes("async function carbonHarborReferences"));
    inputs.push({ name: "workflow.mjs", bytes: Promise.resolve(Buffer.from(workflowSource)) });
    for (const input of inputs) {
        const { name } = input;
        const bytes = await input.bytes;
        const sha256 = hash(bytes);
        const file = path.join(directory, `${sha256}-${name}`);
        await immutable(file, bytes);
        sources.push({ name, file, sha256 });
    }
    const manifestFile = path.join(directory, `execution-${workflowRunId}.json`);
    let existing;
    try { existing = JSON.parse(await readFile(manifestFile, "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
    if (existing) {
        assert.deepEqual(existing.sources, sources, "A resumed campaign must use its frozen orchestration sources.");
        assert.deepEqual(existing.scope, scope, "A resumed campaign must retain its frozen execution configuration.");
        return existing;
    }
    const manifest = { workflowRunId, projectId, campaignId: project.materialCampaign.id, sources, scope,
        nodeVersion: process.version, transportPolicy: "No automatic paid retry; preserve uncertain outcomes.",
        reviewPolicy: "Fresh independent context and ten audited native visual inspections per screen/attempt.",
        approvals: "Direction only; no material/framework/software approval." };
    await immutable(manifestFile, json(manifest));
    return manifest;
}

export async function generateCurrent() {
    const project = await state();
    assertCampaign(project);
    const round = project.rounds.at(-1);
    assert.equal(round.campaignId, project.materialCampaign.id);
    assert.notEqual(round.agentReview.status, "cancelled", "The user cancelled this round.");
    assert(!round.variants.some((variant) => ["generating", "failed", "unknown", "interrupted"].includes(variant.status)),
        "An unsettled or unsuccessful transport request needs explicit recovery, not another paid request.");
    if (!round.variants.some((variant) => variant.status === "pending")) return { roundId: round.id, generated: false };
    const after = await workbench.generateRound(projectId, { roundId: round.id });
    const completed = after.rounds.at(-1);
    assert(completed.variants.every((variant) => variant.status === "succeeded"),
        "Transport failed or outcome is unknown. No automatic paid retry; preserve partial results and stop for explicit recovery.");
    return { roundId: completed.id, revision: after.revision, generated: true,
        images: completed.variants.filter((variant) => variant.reviewStatus === "awaiting-review").map((variant) => ({
            imageId: variant.id, attemptId: variant.successfulAttemptId, imageHash: variant.sha256 })) };
}

export async function selectCurrentBest() {
    const project = await state();
    assertCampaign(project);
    const round = project.rounds.at(-1);
    assert(agentReviewFinished(round), "Best-attempt presentation requires a terminal reviewed batch.");
    assert.notEqual(round.agentReview.status, "cancelled", "The user cancelled this round.");
    if (round.variants.every((variant) => variant.presentation?.selection === "best-reviewed")) {
        return { roundId: round.id, revision: project.revision, alreadySelected: true };
    }
    const after = await workbench.selectBestReviewedAttempts(projectId, { expectedRevision: project.revision, roundId: round.id });
    return { roundId: round.id, revision: after.revision, alreadySelected: false };
}

export async function planNext() {
    const project = await state();
    assertCampaign(project);
    const assigned = new Set(project.rounds.flatMap((round) => round.variants.map((variant) => variant.scenarioId)));
    const missing = project.materialCampaign.scenarios.filter((scenario) => !assigned.has(scenario.scenarioId));
    if (!missing.length) return null;
    assert(missing.length >= 5);
    assert(agentReviewFinished(project.rounds.at(-1)), "Finish the current bounded review before another batch.");
    const sourcePolicy = project.rounds.find((round) => round.id === originalRoundId).agentReview;
    const criteria = structuredClone(sourcePolicy.criteria);
    const task = criteria.find((criterion) => criterion.id === "named-task-and-composition");
    task.passCondition = scope.taskPassCondition ?? "The image visibly fulfils its named scenario in specification 177 and the user-authorized fifteen-screen coverage: a clear business purpose, suitable contextual/floating/fixed or focused composition, relevant selected entity and readable next action. The named executive decision is supported, not merely a decorative map or repeated dashboard. Judge this task, not every capability on every screen. A map is not universal; the dedicated document and accessible workspaces intentionally omit it.";
    if (scope.craftPassCondition) criteria.find((criterion) => criterion.id === "readable-workspace-craft").passCondition = scope.craftPassCondition;
    if (scope.additionalCriteria) criteria.push(...structuredClone(scope.additionalCriteria));
    const input = {
        expectedRevision: project.revision, kind: "materials", campaignId: project.materialCampaign.id,
        rationale: scope.rationale ?? "Explicit user-authorized expansion to fifteen distinct construction references in the approved visual family. Retain existing screen attempts and criteria/history. This five-screen batch supplies missing business/control scenarios, without invented human scores or material approval. Each screen receives its own independent critic and bounded repairs.",
        agentReview: { criteria, evidence: structuredClone(sourcePolicy.evidence), maxAttemptsPerVariant: 25, noProgressLimit: 4 },
        variants: missing.slice(0, 5).map((scenario) => {
            const index = definitions.findIndex((entry) => entry[0] === scenario.scenarioId);
            const canon = project.specification.scenarios.find((entry) => entry.id === scenario.scenarioId);
            return { scenarioId: scenario.scenarioId, title: `${String(scenario.number).padStart(2, "0")} - ${scenario.title}`,
                referenceIds: [approvedImageId],
                prompt: `${shell}\n\nCREATE THIS DISTINCT SCREEN IN THE APPROVED VISUAL FAMILY.\nScenario: ${scenario.title}\nWorkspace: ${canon.workspace}\nBusiness purpose: ${scenario.purpose}\nComposition: ${scenario.composition}\nExecutive decisions: ${scenario.executiveDecisions}\nCanonical task: ${canon.requiredContent}\n\n${details[index]}\n\n${truth}\n\nThis is a buildable interactive-UI concept, not a presentation poster. Show only relevant detail, but make the important task, values, statuses and action legible. Preserve the selected reference's world/material language whenever a spatial view appears. Background geography is context, not a requirement for every reusable scenario. Do not copy corrupt reference glyphs. Never present a static picture as implemented functionality.`,
            };
        }),
    };
    const after = await workbench.planRound(projectId, input);
    return { roundId: after.rounds.at(-1).id, revision: after.revision, scenarioIds: input.variants.map((entry) => entry.scenarioId) };
}

export async function finalize(workflowRunId) {
    const project = await state();
    assertCampaign(project);
    const campaign = project.materialCampaign;
    const directory = path.join(base, "campaigns", campaign.id);
    const screens = [];
    for (const scenario of campaign.scenarios) {
        const round = project.rounds.find((entry) => entry.campaignId === campaign.id && entry.variants.some((variant) => variant.scenarioId === scenario.scenarioId));
        assert(round && agentReviewFinished(round));
        const variant = round.variants.find((entry) => entry.scenarioId === scenario.scenarioId);
        const file = await workbench.resolveImage(projectId, variant.id);
        const review = latestAgentReview(variant);
        assert(review && variant.presentation?.selection === "best-reviewed", "Final overview must show best reviewed saved attempts.");
        const attempt = variant.attempts.find((entry) => entry.id === variant.successfulAttemptId);
        let businessReview;
        for (const purpose of ["coverage", "iteration"]) {
            const source = path.join(directory, "reviews", `${scenario.scenarioId}-${variant.successfulAttemptId}-${purpose}`, "critic-result.json");
            try {
                const critic = JSON.parse(await readFile(source, "utf8"));
                assert.equal(critic.review.attemptId, variant.successfulAttemptId);
                assert.equal(critic.review.imageHash, variant.sha256);
                const audit = JSON.parse(await readFile(path.join(path.dirname(source), "review-tool-audit.json"), "utf8"));
                assert.equal(audit.criticResultSha256, hash(await readFile(source)));
                assert.equal(audit.actualImageCalls.length, 10);
                businessReview = { source, actor: "agent-review", workflowRunId: critic.workflowRunId,
                    assessment: critic.businessAssessment, repairRecommendations: critic.repairRecommendations,
                    passingChecks: critic.review.results.filter((entry) => entry.status === "pass").length,
                    totalChecks: critic.review.results.length,
                    unresolved: critic.review.results.filter((entry) => entry.status !== "pass") };
                break;
            } catch (error) { if (error.code !== "ENOENT") throw error; }
        }
        assert(businessReview, "Every selected reference needs an audited critic under the expanded business-purpose scope.");
        screens.push({ ...scenario, roundId: round.id, imageId: variant.id, attemptId: variant.successfulAttemptId,
            imageHash: variant.sha256, width: variant.width, height: variant.height, file,
            attemptNumber: attempt.number, attemptsUsed: variant.attempts.length, noProgress: variant.noProgress,
            reviewStatus: variant.reviewStatus, reviewReason: variant.reviewReason ?? null, reviewId: review.id,
            passingChecks: review.results.filter((entry) => entry.status === "pass").length, totalChecks: review.results.length,
            unresolved: review.results.filter((entry) => entry.status !== "pass"),
            businessReview,
            history: variant.attempts.map((entry) => ({ id: entry.id, number: entry.number, status: entry.status, imagePath: entry.imagePath,
                sha256: entry.sha256, reviewId: variant.agentReviews.find((report) => report.attemptId === entry.id)?.id ?? null })),
        });
    }
    assert.equal(screens.length, scope.scenarioCount);
    const inventoryFile = path.join(directory, scope.inventoryName);
    let inventory;
    try { inventory = JSON.parse(await readFile(inventoryFile, "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
    if (inventory) {
        assert.equal(inventory.workflowRunId, workflowRunId);
        assert.equal(inventory.campaignId, campaign.id);
        assert.deepEqual(inventory.screens.map(({ imageId, attemptId, imageHash }) => ({ imageId, attemptId, imageHash })),
            screens.map(({ imageId, attemptId, imageHash }) => ({ imageId, attemptId, imageHash })));
    }
    inventory ??= { workflowRunId, projectId, campaignId: campaign.id, revision: project.revision,
        authorization: scope.rationale ?? authorization, scopeAmendments: campaign.scopeAmendments ?? [], priorInventory: scope.priorInventory ?? null,
        priorWorkflowRunId: scope.priorWorkflowRunId ?? null,
        limits: { totalAttemptsPerScenario: 25, consecutiveNoProgress: 4 },
        paidAttemptsUsed: screens.reduce((sum, entry) => sum + entry.attemptsUsed, 0),
        approvedDirectionOnly: [approvedImageId], materialApproval: null, frameworkApproval: null, softwareAcceptance: null,
        screens };
    await immutable(inventoryFile, json(inventory));
    const { stdout } = await runFile("python", [path.join(scratch, "carbon-harbor-campaign-images.py"), "overview",
        directory, inventoryFile, ...(scope.overviewName ? [scope.overviewName] : [])], { maxBuffer: 1024 * 1024 });
    return { ...JSON.parse(stdout), workflowRunId, projectId, campaignId: campaign.id, revision: project.revision,
        paidAttemptsUsed: inventory.paidAttemptsUsed, passed: screens.filter((entry) => entry.reviewStatus === "passed").length,
        businessCoveragePassed: screens.filter((entry) => entry.businessReview.unresolved.length === 0).length,
        businessCoverageRemaining: screens.filter((entry) => entry.businessReview.unresolved.length).map(({ number, title, businessReview }) => ({
            number, title, ...businessReview })),
        remaining: screens.filter((entry) => entry.reviewStatus !== "passed").map(({ number, title, reviewStatus, reviewReason, unresolved }) => ({
            number, title, reviewStatus, reviewReason, unresolved })), inventoryFile,
        materialApproval: "pending human review", framework: "not started" };
}
