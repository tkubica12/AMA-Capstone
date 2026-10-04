import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scratch = path.dirname(fileURLToPath(import.meta.url));
const root = "D:\\AMA-Capstone";
const base = path.join(root, ".design-workbench", "projects", "carbon-harbor");
const extension = path.join(root, ".github", "extensions", "design-workbench");
const campaignId = "campaign-848e00e2-6a45-4fd0-85a5-7a0955c0656b";
const { createWorkbench } = await import(pathToFileURL(path.join(extension, "core.mjs")));
const { FoundryProvider } = await import(pathToFileURL(path.join(extension, "foundry.mjs")));
const { agentReportSchema } = await import(pathToFileURL(path.join(extension, "schemas.mjs")));
export const coordinator = await import(pathToFileURL(path.join(scratch, "carbon-harbor-campaign.mjs")));
const workbench = await createWorkbench({ root, provider: new FoundryProvider({ root }) });
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = (value) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const authorization = 'User explicitly requested adding the five live-UI executive presentation views discussed: ok, takže můžeme přidat ty "prezentační" pohledy jak jsme se bavili? Scope is five additional screens 16-20, one shared CEO/CFO/CTO story. Retain the existing 25-total-attempt/4-no-progress policy and every original scenario, image, report and counter. This is paid reference-design scope, not material, framework or software approval.';
const chapters = ["stakes", "evidence", "value", "control", "decision"];

const definitions = [
    ["presentation-business-stakes", "Presentation: compliance is a capital decision",
        "Open one shared executive narrative with customer pain, annual exposure hypothesis and the decision made possible by trusted evidence.",
        "Spacious atlas background with geographically grounded ports, huge left-aligned two-line headline, one exposure card and a compact evidence-risk spotlight. Shared chrome is subordinate, not removed.",
        "CEO understands the strategic problem; CFO recognises the supplied economic baseline; CTO sees evidence quality as the decision dependency."],
    ["presentation-evidence-journey", "Presentation: one missing proof, one blocked forecast",
        "Drill from a selected shipment into its original source and verifier gap; show the proposed repair path without fabricating a completed request or approval.",
        "Close installation context with continuous working-port water; oversized headline; floating flat source page beside a short evidence-to-decision chain. No full-screen document desk or dense shipment register.",
        "CEO sees one tangible business story; CFO sees why exposure cannot be trusted yet; CTO inspects version/page provenance and the stop condition."],
    ["presentation-cfo-value", "Presentation: conditional EUR6m value",
        "Explain EUR40m versus EUR34m on identical annual portfolio, import-period and price-reference assumptions, separating hypothesis from realised benefit.",
        "Map-free Finance presentation focus: enormous EUR6m/15% hypothesis, readable linear comparison, one open assumptions drawer and a restrained finance-review gate.",
        "CFO can challenge the economics; CEO sees conditional value; CTO sees a reproducible comparison rather than invented legal arithmetic."],
    ["presentation-cto-control", "Presentation: every decision has proof and a gate",
        "Defend five bounded responsibilities, typed deterministic tools, provenance, exact-revision authority and a denied filing in one explicitly synthetic trace.",
        "Map-free live Evidence/Trace focus: large headline, five flat connected responsibility lanes, one selected typed-tool inspector and an unmistakable denied sign-off gate.",
        "CTO inspects contracts, versions and controls; CFO sees finance authority stay separate; CEO sees explainable and governed automation."],
    ["presentation-executive-decision", "Presentation: from one shipment to a governed platform",
        "Close with a controlled pilot proposal, measurement plan, production limitations and reusable configuration, leading to one joint customer decision.",
        "Return to a quiet spacious atlas, huge closing claim, compact CEO/CFO/CTO decision cards and a labelled proposed roadmap. Only a View pilot proposal action, never an executed approval.",
        "CEO sponsors the proposed pilot; CFO agrees baseline and success measures; CTO agrees control/connector validation before production."],
];

const details = [
    "Use the dominant headline 'Compliance is a capital decision'. World is active; Story is selected and the focus bar says Presentation / 1 of 5. One large card says 'EUR 40m / supplied annual hypothesis / 2026', not payable liability or a measured result. A readable small callout says 'Evidence quality gates the forecast'. Synthetic demo remains visible. Ports may be selectively shown or routes omitted; if shown, Sines is Atlantic Portugal, Barcelona Mediterranean Spain, Tangier Morocco, Odesa Ukraine and Ain Sokhna Gulf of Suez. Do not invent live ship positions, route progress or verified-coverage percentages. A visible 'Inspect portfolio' affordance enters real workspace context. Keep the headline visibly larger than normal interface section headings, with a maximum of three short supporting statements.",
    "Use the dominant headline 'One missing proof. One blocked forecast.' Story Presentation / 2 of 5; Documents is active but its selected source is SHP-026 / Demo Sokhna Cement. Show a clearly synthetic original exhibit v1 / page 2, with 18,000 t clinker and a source highlight, not invented accredited emissions data. Three readable states: 'Source retained', 'Technical checks recorded - not accredited verification', 'Verifier evidence missing / calculation blocked'. Supplier Data owns extraction and technical validation as substeps of one responsibility. Proposed next action is 'Preview evidence request / Not sent', with the accountable synthetic team 'Importer supplier-evidence team'; do not claim a request was sent. The loading-port installation is the same canonical Demo Sokhna model and meets continuous Gulf water. Close framing may omit the broad route. 'Open source p.2' is a real-work drill-down affordance. This chapter explains cause and proposed repair; it does not mutate the current missing-evidence fixture.",
    "Use the dominant headline 'EUR 6m potential. Not realised savings.' Story Presentation / 3 of 5, Finance active, annual hypothesis selected rather than a shipment. A large linear zero-based chart shows EUR40m baseline and EUR34m conditional evidence scenario, EUR6m / 15% exposure reduction, not emissions-intensity reduction. Label the annual portfolio as separate from the three demo shipments. Open assumptions are legible: '2026 annual import portfolio', 'Same portfolio and import period', 'Same illustrative 2026 import-quarter certificate-price reference', 'No purchase-day repricing', 'Eligible accredited evidence still required', 'Adjustment eligibility needs review', 'Unit certificate price not supplied'. Never invent a price/factor to make it appear calculated. Q2 is an internal close, not annual legal scope or a quarterly definitive declaration. These are supplied hypothesis totals, not a validated rules result. Reviewer gate: 'Forecast review pending / no purchase executed'. Show 'Inspect assumptions' and optional 'Compare scenarios' view-only controls. The story does not approve a forecast.",
    "Use the dominant headline 'Every decision has a proof and a gate.' Story Presentation / 4 of 5, Evidence active, SHP-026 selected. Exactly five numbered responsibility lanes: 1 Supplier Data (extract_fields and technical_validate are substeps here), 2 Emissions Calculation, 3 Customs Reconciliation, 4 Certificate Strategy, 5 Declaration Filing. 'Synthetic trace / DEMO-TRACE-026' is visible. Inspector shows a genuine schema declaration, not just example JSON: 'goodsMass: number [t]', 'verifierEvidence: documentRef | null', 'ruleVersion: string', 'result: Pending | Blocked'. Selected calculate_emissions is 'Deterministic / versioned / blocked: verifier evidence missing'. Source v1 / p.2 and proposed demo rule context are inspectable; no numerical official factor or hidden reasoning. A clearly synthetic denied-action example says 'submit_declaration / Denied / authorised declarant sign-off missing / draft v3 / no receipt'. Finance reviewer is a separate role, not the declarant. 'Inspect tool contract' and 'Open original source' are drill-down affordances. Stages are not all green and no executed business transaction is fabricated.",
    "Use the dominant headline 'From one shipment to a governed platform.' Story Presentation / 5 of 5, World active, same portfolio and unchanged selected shipment. Three compact readable decision cards: 'CEO - sponsor a controlled pilot', 'CFO - agree baseline and success measures', 'CTO - validate controls and connector path'. Label these Proposed next decisions, not accepted approvals. A short measurement strip says 'Evidence completeness / reviewer effort / forecast delta / unit cost'; results are not measured yet. Roadmap 'Pilot -> connector validation -> controlled rollout' is visibly Proposed. Targets, not measured results: 70% declaration-effort reduction and 10-15% certificate-cost improvement; zero penalties is an operational target, never a guarantee. Keep roadmap and limitations concise: synthetic data, simulated filing connector, production integration pending. Primary control 'View pilot proposal'; secondary 'Return to live work'. Do not add an 'Approved pilot' or fabricated customer endorsement. Return to the same canonical atlas as the opening; route lines and decorative moving vessels may be omitted. Configuration-based chapters and optional maps support reuse beyond CBAM.",
];

const shell = "Render a premium LIVE-APPLICATION PRESENTATION STATE, not a standalone slide, poster, marketing landing page, browser tab strip or external deck. Native 3840x2160 PNG, approved Carbon Harbor navy/cyan/copper visual family, matte softly lit maritime models when a scene is relevant, crisp flat live HTML-like panels. One dominant headline roughly 64-96 px at the 1920x1080 design viewport, visibly at least twice an ordinary section title. Sparse supporting copy, strong negative space, no wall of tiny cards. Preserve the common header ordering: Carbon Harbor / Synthetic demo / Work-Story; Portfolio Cement & nitrogen fertilisers; Importer Demo Iberia Imports; Period Q2 2026; Search; Demo User. Story is selected. Keep the ten navigation workspaces in their established order, with one active; chrome remains legible but subordinate. Do not introduce a different product shell. A slim fixed presenter strip has chapter counter and five ordered markers, Back / Next / Pause / Exit story, plus a readable 'View navigation only' qualifier. Each screen has one contextual real-work drill-down control. Focus mode is inside Story, not a separate application or a third unrelated global mode. Do not show private presenter notes or secondary speaker displays as the audience view. Chapter navigation restores view context only: never approves, buys, files, changes a source or rolls back business records. Pause and reduced-motion capability are design intent, not proof of tested interactions. Maps are optional: Finance and Trace here intentionally use precise flat 2D live workspaces.";

async function immutable(file, bytes) {
    try { await writeFile(file, bytes, { flag: "wx" }); }
    catch (error) {
        if (error.code !== "EEXIST") throw error;
        assert.equal(digest(await readFile(file)), digest(bytes), `Immutable presentation artifact conflict: ${file}`);
    }
}

async function priorInventory() {
    const file = path.join(base, "campaigns", campaignId, "terminal-reference-inventory.json");
    const bytes = await readFile(file);
    const inventory = JSON.parse(bytes);
    assert.equal(inventory.screens.length, 15);
    return { file, sha256: digest(bytes), inventory };
}

export async function assertOriginalReferences(project) {
    const prior = await priorInventory();
    for (const screen of prior.inventory.screens) {
        const round = project.rounds.find((entry) => entry.id === screen.roundId);
        const variant = round.variants.find((entry) => entry.id === screen.imageId);
        assert.equal(variant.successfulAttemptId, screen.attemptId);
        assert.equal(variant.sha256, screen.imageHash);
        assert.equal(variant.attempts.length, screen.attemptsUsed);
        assert.equal(variant.noProgress, screen.noProgress);
        assert.equal(variant.reviewStatus, screen.reviewStatus);
    }
    return { file: prior.file, sha256: prior.sha256 };
}

export async function initializePresentation() {
    let project = await workbench.getState("carbon-harbor");
    assert.equal(project.phase, "materials");
    assert.equal(project.materialCampaign.id, campaignId);
    const previous = await assertOriginalReferences(project);
    const matched = project.materialCampaign.scopeAmendments?.find((entry) =>
        entry.scenarios.length === 5 && entry.scenarios.every((scenario, index) => scenario.scenarioId === definitions[index][0]));
    let amendment = matched;
    if (!matched) {
        assert.equal(project.materialCampaign.scenarios.length, 15);
        const presets = project.specification.scene.cameraConventions.presets;
        const scenes = [presets.overview, presets["installation-sokhna"], null, null, presets.overview];
        const workspaces = ["World", "Documents", "Finance", "Evidence", "World"];
        const selections = ["shipment-026", "shipment-026", "scenario-finance-hypothesis", "shipment-026", "shipment-026"];
        const scenarios = definitions.map(([scenarioId, title, purpose, composition, executiveDecisions], index) => ({
            scenarioId, title, purpose, composition, executiveDecisions,
            canonicalScenario: {
                id: scenarioId, kind: "presentation", materialBatch: 4, viewport: { width: 1920, height: 1080 },
                generationSize: "3840x2160", workspace: workspaces[index], selectedId: selections[index],
                layer: ["finance", "evidence", "finance", "evidence", "finance"][index], camera: scenes[index],
                fixture: "syntheticFixtures", requiredContent: details[index],
                presentation: { mode: "story-focus", sequenceId: "executive-shared-narrative", chapterId: chapters[index],
                    chapterNumber: index + 1, chapters, audience: ["CEO", "CFO", "CTO"], optionalSpatialContext: true,
                    presenterControls: ["Back", "Next", "Pause", "Exit story", "Inspect context"],
                    navigationIntent: "story.chapter", transactionSideEffects: "none",
                    pauseAndReducedMotion: "required later; concept art is not functional proof",
                    reentry: "Restore workspace, selected entity, optional camera and contextual panels; never business data.",
                    chapterGroups: [["exposure"], ["cause", "repair"], ["value"], ["control", "trust"], ["decision"]][index] },
            },
        }));
        project = await workbench.extendMaterialCampaign("carbon-harbor", {
            expectedRevision: project.revision, campaignId, title: "Carbon Harbor - 20 numbered reference screens",
            authorization, maxAttemptsPerVariant: 25, noProgressLimit: 4, scenarios,
        });
        amendment = project.materialCampaign.scopeAmendments.at(-1);
    }
    assert.equal(project.materialCampaign.scenarios.length, 20);
    assert.equal(project.specificationRevision, amendment.specificationRevision);
    await assertOriginalReferences(project);
    const directory = path.join(base, "campaigns", campaignId, "scope-amendments", amendment.id);
    await mkdir(directory, { recursive: true });
    const businessContextFile = path.join(directory, "executive-presentation-business-context.json");
    const originalBusiness = JSON.parse(await readFile(path.join(base, "campaigns", campaignId, "business-context.json"), "utf8"));
    await immutable(businessContextFile, json({
        ...originalBusiness, userAuthorization: authorization, priorInventory: previous,
        presentationGoal: "A five-state live-UI executive narrative, large headline hierarchy, varied contextual and map-free workspaces, real-work drill-down and visibly safe presenter controls. One shared story, not three audience decks or static slides pasted over UI.",
        reviewBoundary: "Inspect this chapter for its named primary purpose. Do not demand the entire deck's capabilities on each frame. Missing economic assumptions, unqualified targets or claimed live integration remain defects. Navigation controls do not prove implemented behavior.",
        pricing: project.specification.scene.syntheticFixtures.annualScenario,
        sharedFixtures: project.specification.scene.syntheticFixtures,
        chapters: project.materialCampaign.scenarios.slice(15),
        presenterContract: project.specification.scenarios.filter((entry) => entry.kind === "presentation"),
    }));
    const result = { projectId: "carbon-harbor", campaignId, amendmentId: amendment.id,
        specificationRevision: amendment.specificationRevision, businessContextFile, priorInventory: previous,
        priorWorkflowRunId: "23a33c68-1536-44e2-928e-d771c6d80c70",
        configurationArtifact: path.join(directory, "execution-configuration.json"),
        definitions, details, shell,
        taskPassCondition: "The image visibly fulfils its exact current canonical presentation scenario and named executive decision with suitable contextual or focused composition, relevant selection and a readable next action. It remains a buildable live-application state, not a static slide, generic dashboard, decorative map or list of Azure icons. Judge this chapter's purpose, not every capability on every screen. Maps are optional, and the dedicated Finance and Trace chapters omit them.",
        additionalCriteria: [
            { id: "presentation-focus-and-hierarchy", passCondition: "One clear headline is visibly dominant and substantially larger than normal UI headings; sparse supporting content leaves space for the live workspace to explain the claim. The chapter is useful to the shared CEO/CFO/CTO audience and visibly supports its particular business purpose. Do not accept a normal dense dashboard with a slightly larger card as presentation focus." },
            { id: "presentation-controls-and-reentry", passCondition: "The shared Story context, ordered five-chapter progress/counter, Back/Next, Pause and Exit story are identifiable and legible. A named contextual drill-down into real work is visible. View-only navigation is explicit and never implies purchase, approval, filing, record mutation or rollback. Artwork does not claim tested presenter behavior." },
        ],
    };
    await immutable(path.join(directory, "execution-configuration.json"), json(result));
    return result;
}

export function configurePresentation(configuration) {
    coordinator.configureScope({
        ...configuration, originalSpecificationRevision: 177, scenarioCount: 20,
        businessContextFile: configuration.businessContextFile, configurationFile: fileURLToPath(import.meta.url),
        inventoryName: "terminal-reference-inventory-20.json",
        rationale: authorization,
    });
}

export async function criticSchema(job, reviewerLabel) {
    const packet = JSON.parse(await readFile(job.packetFile, "utf8"));
    const report = structuredClone(agentReportSchema.properties.reviews.items);
    report.properties.imageId = { type: "string", const: packet.image.imageId };
    report.properties.attemptId = { type: "string", const: packet.image.attemptId };
    report.properties.imageHash = { type: "string", const: packet.image.imageHash };
    if (reviewerLabel) report.properties.checker = { type: "string", const: reviewerLabel };
    const sources = [
        ...packet.evidence,
        ...packet.image.derivatives.map((entry) => ({ ...entry, locator: entry.file, kind: "image" })),
        ...packet.references.map((entry) => ({ ...entry, locator: entry.file, kind: "image" })),
    ];
    report.required.push("evidence");
    report.properties.evidence = { type: "array", items: { oneOf: sources.map((source) => ({
        type: "object", required: ["id", "kind", "locator", "sha256", "description"],
        properties: {
            id: { type: "string", const: source.id }, kind: { type: "string", const: source.kind },
            locator: { type: "string", const: source.locator }, sha256: { type: "string", const: source.sha256 },
            description: { type: "string" },
        },
    })) } };
    report.properties.results.items.properties.checkId = { type: "string", enum: packet.criteria.map((entry) => entry.id) };
    return { type: "object", required: ["review", "businessAssessment", "repairRecommendations"],
        properties: { review: report, businessAssessment: { type: "string" },
            repairRecommendations: { type: "array", items: { type: "string" } } } };
}
