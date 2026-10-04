import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { coordinator, assertOriginalReferences, criticSchema } from "./carbon-harbor-presentation.mjs";

export { coordinator, assertOriginalReferences, criticSchema };
const scratch = path.dirname(fileURLToPath(import.meta.url));
const campaignId = "campaign-848e00e2-6a45-4fd0-85a5-7a0955c0656b";
const directory = path.join("D:\\AMA-Capstone", ".design-workbench", "projects", "carbon-harbor", "campaigns", campaignId);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = (value) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const authorization = 'User identified distracting objects/text in presentation views and requested hiding or locally quieting irrelevant elements. Clarification: "samozřejmě když tam bude zrovne relevantní ovládací prvek pro ilustraci (třeba smlouva nebo trasa nebo takové věci), tak to jako ilustrace použít určitě jde, jen ať tam není moc věcí a ne ty co nejsou pro silde relevantní". Explicit execution request: "udělej to, zapracuj tyhle myšlenky". Redesign only views 16-20; retain original fifteen, all historical attempts/findings, lifetime 25-attempt allowance and four-no-progress stopping rule. No material/framework approval or automatic budget reset.';
const shell = "Carbon Harbor LIVE APPLICATION, Story / Presentation focus, using the approved premium navy/cyan/copper visual family. Native 3840x2160 reference concept. This is a deliberately quiet audience-facing view inside the existing app, NOT the ordinary operational dashboard with a large headline added. One truly dominant two-line headline, generous negative space, a few directly relevant sharp live UI illustrations. HIDE the ten-row workspace rail, shipment registers, routine inspectors, Search, account, portfolio/importer/period selectors and irrelevant status trays. Keep only small Carbon Harbor / Synthetic demo / Story presentation identity. A restrained low-contrast footer has the same five chapter names in this exact order: Stakes, Evidence, Value, Control, Decision. Highlight only the current named chapter; show its correct N/5 counter. Small Back, Next, Pause, Exit story controls plus 'View navigation only'. Each frame has one named contextual Inspect/Open/View control for real-work detail. Exiting/drilling returns view context only, never approval, purchase, filing, source mutation or business-data rollback. Focus mode is not a third unrelated application. Maps are OPTIONAL. Where useful, keep a quiet matte maritime 3D background with local navy/dark gradients; remove unrelated port labels, routes, decorative moving vessels and activity. Never blur the whole dashboard, never blur critical text or relevant evidence. A contract, source excerpt, route, chart, process or useful real control is welcome when it explains this exact chapter. Do not enforce a map-only rule or an arbitrary one-object maximum. Financial assumptions and meaning-changing qualifications must be genuinely readable beside the claim, not tooltip-only microtype. No private speaker notes. Concept art is not proof of working controls.";
const addendum = "## Presentation focus revision (16-20)\nExplicit user-directed override for the five presentation scenarios only; work scenarios 01-15, fixtures, geometry and normal operational chrome remain unchanged. The ordinary full-shell/navigation requirement does NOT apply to audience-facing presentation focus. Hide irrelevant lists, menus, selectors, search, account, inspectors, labels and motion. Preserve small product identity and synthetic Story context, one dominant claim, a few directly relevant sharp illustrations and restrained presenter navigation. Maps are optional; use quiet 3D context and local dark gradients where relevant, never whole-dashboard blur. Relevant documents/contracts/controls/routes/charts/processes may remain prominent. Do not force one object or remove meaningful qualifiers. Readable assumptions, authority boundaries and synthetic-state labels remain adjacent to their claims. Inspection and exit restore view state, never business data. Shared chapter order is Stakes, Evidence, Value, Control, Decision.";
const compositions = [
    "Quiet canonical atlas, dominant capital-decision headline and one annual exposure illustration; no operational sidebars or unrelated route/status overlays.",
    "Quiet continuous-water Sokhna port detail, a selected sharp original source excerpt and its missing-verifier state; no full document desk, dense table or unrelated inspector.",
    "Map-free financial focus: huge conditional value headline, one simple zero-based two-bar chart and one readable compact assumptions block; no finance ledger or dashboard chrome.",
    "Map-free trust focus: dominant proof-and-gate headline, exactly five concise responsibility nodes and a short explicit permission boundary; technical detail on demand, no trace-table wall.",
    "Quiet canonical atlas, dominant closing claim and one concise proposed pilot illustration with CEO/CFO/CTO decision responsibilities; no unrelated metrics, registers or repeated financial targets.",
];
const details = [
    "Headline 'Compliance is a capital decision'. Quiet atlas from the canonical opening camera, subdued unlabelled port models; no decorative ship positions, route spaghetti, shipment lists or inspector. One prominent 'EUR 40m / Annual 2026 hypothesis' illustration and a short supporting claim 'Evidence quality gates the forecast'. Do not imply payable liability, realised results or verified coverage. Essential synthetic label remains readable. Contextual action 'Inspect portfolio'. Footer Stakes selected / 1/5. A relevant local route may illustrate the network, but omit it if it adds no explanatory value. Keep the main headline much larger than interface labels.",
    "Headline 'One missing proof. One blocked forecast.' Quiet Demo Sokhna installation/working port touching continuous Gulf water. Keep a sharp selected source excerpt, NOT a whole document desk: 'Synthetic supplier exhibit / v1 / p.2', 'Demo Sokhna Cement', '18,000 t clinker'. Source highlight is relevant. Beside it a short evidence-state illustration: 'Source retained', 'Technical checks recorded - not accredited verification', 'Verifier evidence missing / calculation blocked'. Compact next step 'Preview evidence request / Not sent' and owner 'Importer supplier-evidence team' may form the same relevant illustration. Contextual action 'Open source p.2'. No ledger, navigation rail, unrelated source fields or oversized inspector. Missing evidence stays missing; no sent request or approval. Footer Evidence selected / 2/5, not a separate local chapter sequence.",
    "Headline 'EUR 6m potential. Not realised savings.' Map-free quiet financial focus. One flat linear zero-based chart: EUR40m baseline versus EUR34m conditional evidence scenario, EUR6m / 15% annual exposure hypothesis. Label 'Annual 2026 portfolio hypothesis - separate from sample shipments'. Readable compact assumption block adjacent to the chart: same portfolio, import period, rule version and illustrative 2026 import-quarter certificate-price reference; no purchase-day repricing. Conditional eligible accredited evidence still required; adjustment eligibility needs review; unit certificate price not supplied. Supplied hypothesis totals, not validated deterministic results. Short gate 'Forecast review pending / no purchase executed'. Contextual 'Inspect assumptions'. Hide ledger, search, selectors and dense side panels. Footer Value selected / 3/5. Do not invent a unit price or factor.",
    "Headline 'Every decision has proof and a gate.' Map-free quiet trust focus. Exactly five succinct connected responsibility nodes: Supplier Data, Emissions Calculation, Customs Reconciliation, Certificate Strategy, Declaration Filing. Technical validation remains a substep of Supplier Data, not a sixth role. One selected node may carry a brief relevant illustration 'Deterministic / typed / versioned calculation - blocked: verifier evidence missing'. A concise evidence thread 'Source v1 / p.2 -> rule version -> calculation -> approval -> receipt' is acceptable if readable and not visually competing. One short boundary 'Finance review is not declarant sign-off'. A synthetic denied-filing example 'Draft v3 / sign-off missing / no receipt' stays small but readable, not a full inspector. 'Synthetic trace / DEMO-TRACE-026'. Contextual 'Inspect tool contract' opens typed schema detail on demand; do NOT display the full trace table or JSON schema in this presentation frame. No all-green stages or executed filing. Footer Control selected / 4/5. View navigation only is plain text, never an off-looking toggle.",
    "Headline 'From one shipment to a governed platform.' Quiet canonical atlas matching the opening, no route clutter or operational panels. One concise illustration clearly labelled 'Proposed controlled pilot': 'CEO - sponsor pilot', 'CFO - agree baseline and success measures', 'CTO - validate controls and connector path'. Measurement, not results: evidence completeness / reviewer effort / forecast delta / unit cost. If a short Pilot -> connector validation -> controlled rollout path appears, label it Proposed. Readable boundary 'Synthetic data / simulated filing connector / production integration pending'. Primary 'View pilot proposal', secondary 'Return to live work'. These are view-only next decisions, not accepted approvals. Do NOT repeat certificate-cost percentages or financial target numbers here; they belong in the Value chapter with its assumptions. No success guarantee, customer endorsement or fabricated measured outcome. Footer Decision selected / 5/5.",
];

async function immutable(file, bytes) {
    try { await writeFile(file, bytes, { flag: "wx" }); }
    catch (error) {
        if (error.code !== "EEXIST") throw error;
        assert.equal(hash(await readFile(file)), hash(bytes), `Immutable focus artifact conflict: ${file}`);
    }
}

export function buildFocusRevision(project) {
    assert.equal(project.revision, 526, "Reconcile any newer human edits before applying this saved request.");
    assert.equal(project.specificationRevision, 438);
    const round = project.rounds.at(-1);
    assert.equal(round.id, "round-be83b48f-8b3e-4171-8d17-e02cd84a1dad");
    assert.equal(round.agentReview.maxAttemptsPerVariant, 25);
    assert.equal(round.agentReview.noProgressLimit, 4);
    assert.equal(round.designRevisions?.length ?? 0, 0);
    const criteria = structuredClone(round.agentReview.criteria);
    criteria.find((entry) => entry.id === "consistent-application-shell").passCondition =
        "The focused presentation retains coherent Carbon Harbor identity, visible Synthetic demo and Story presentation context, the approved visual language and restrained same-app inspection/exit affordances. Full operational header controls, search, account, ten-row navigation, routine inspectors and registers are intentionally HIDDEN. Do not demand ordinary workspace chrome in this scoped audience view. No unrelated product, five-chat dashboard or externally pasted deck.";
    criteria.find((entry) => entry.id === "named-task-and-composition").passCondition =
        "The image fulfils its revised canonical presentation chapter and exact CEO/CFO/CTO business decision through a dominant readable claim and directly relevant illustrations. A live source excerpt, contract, route, control, financial chart or process is welcome when it explains this chapter. Focus metadata preserves underlying workspace/selection even when chrome is hidden. Maps are optional; dedicated financial/trust chapters are map-free. Do not demand full-workflow detail, schema tables or another chapter's numbers in this frame.";
    criteria.find((entry) => entry.id === "presentation-focus-and-hierarchy").passCondition =
        "A genuinely dominant headline and generous quiet space make the current claim immediately clear. Visible panels, controls, source excerpts, routes, charts and process nodes directly explain that claim or its next decision. Unrelated operational navigation, search/account/selectors, registers, inspectors, decorative routes/labels and motion are hidden, not merely blurred or made tiny. Relevant illustrations remain sharp. There is no map-only requirement or arbitrary one-object limit. Financial and authority qualifiers remain readable; sparse must not mean misleading.";
    criteria.find((entry) => entry.id === "presentation-controls-and-reentry").passCondition =
        "Restrained shared Story presenter navigation contains Stakes, Evidence, Value, Control, Decision in that order, with the correct chapter highlighted and matching N/5 counter, plus Back/Next, Pause and Exit story. The chapter's contextual Inspect/Open/View action is identifiable. View navigation only is readable plain text, not an ambiguous off-looking toggle. Navigation/drill-down/exit never implies purchase, approval, filing, source mutation or business rollback. Concept art does not prove implementation.";
    return { expectedRevision: project.revision, campaignId, roundId: round.id, authorization,
        rationale: "Apply the user's relevance-driven focus correction to 16-20 only; version changed requirements, do not manufacture passes or restart stalled automatic budgets.",
        styleGuideAddendum: addendum, criteria,
        variants: round.variants.map((variant, index) => {
            const scenario = project.specification.scenarios.find((entry) => entry.id === variant.scenarioId);
            assert.equal(scenario.kind, "presentation");
            return { imageId: variant.id, composition: compositions[index],
                canonicalScenario: { ...scenario, requiredContent: details[index],
                    presentation: { ...scenario.presentation, focus: "claim-relevant illustrations only",
                        hiddenOperationalChrome: true, detailedWork: "On contextual drill-down, not a permanent presentation inspector.",
                        visibleChapterLabels: ["Stakes", "Evidence", "Value", "Control", "Decision"] } },
                prompt: `${shell}\n\nPRESENTATION CHAPTER ${index + 1} OF FIVE.\n${details[index]}\n\nComposition: ${compositions[index]}\nThe underlying selected workspace/entity and original synthetic business fixture remain unchanged. Preserve the approved reference's matte maritime world/material language where visible, but do not copy its full operational chrome. This user's focused presentation composition supersedes earlier full-header/rail generation requests for this frame. No real AIS, measured savings, accredited verification, executed purchase, autonomous filing, approval or receipt. Render only claim-relevant detail and genuinely readable qualifiers. This is concept art for a live UI, not proof of working interactions.`,
            };
        }),
    };
}

export async function saveFocusInput() {
    const project = await coordinator.state();
    await assertOriginalReferences(project);
    const input = buildFocusRevision(project);
    const file = path.join(scratch, "carbon-harbor-focus-revision-input.json");
    await immutable(file, json(input));
    return { file, expectedRevision: project.revision, imageIds: input.variants.map((entry) => entry.imageId) };
}

export async function initializeFocus() {
    const project = await coordinator.state();
    const prior = await assertOriginalReferences(project);
    const round = project.rounds.at(-1);
    const amendment = round.designRevisions.at(-1);
    assert.equal(amendment.authorization, authorization);
    assert.equal(round.agentReview.userRevision.id, amendment.id);
    assert.equal(round.activeSpecificationRevision, project.specificationRevision);
    const output = path.join(directory, "design-revisions", amendment.id);
    await mkdir(output, { recursive: true });
    const oldTwentyFile = path.join(directory, "terminal-reference-inventory-20.json");
    const oldTwentyBytes = await readFile(oldTwentyFile);
    const oldBusiness = JSON.parse(await readFile(path.join(directory, "scope-amendments",
        "scope-3285e8dc-c7b4-458f-b44f-47888e9a5f52", "executive-presentation-business-context.json"), "utf8"));
    const businessContextFile = path.join(output, "focus-business-context.json");
    await immutable(businessContextFile, json({ ...oldBusiness, userAuthorization: authorization,
        presentationGoal: "Audience-facing relevance-driven focus: dominant claim, quiet context, a few genuinely useful live illustrations, readable qualifiers. Hide unrelated operational chrome; map optional.",
        reviewBoundary: "Only current chapter's business decision and revised canonical requirements. Do not reimpose full workspace chrome or every deck capability. Do not remove meaning-changing financial/authority qualifiers for aesthetics.",
        chapters: project.materialCampaign.scenarios.slice(15),
        presenterContract: project.specification.scenarios.filter((entry) => entry.kind === "presentation"),
        userFeedback: authorization }));
    const configurationArtifact = path.join(output, "execution-configuration.json");
    const configuration = {
        specificationRevision: project.specificationRevision, originalSpecificationRevision: 177, scenarioCount: 20,
        definitions: project.materialCampaign.scenarios.slice(15).map((scenario) => [
            scenario.scenarioId, scenario.title, scenario.purpose, scenario.composition, scenario.executiveDecisions]),
        details, shell, businessContextFile, configurationFile: fileURLToPath(import.meta.url), configurationArtifact,
        additionalSourceFiles: [path.join(scratch, "carbon-harbor-presentation.mjs")],
        inventoryName: `terminal-reference-inventory-focus-${amendment.id}.json`,
        overviewName: `numbered-20-focused-${amendment.id}.jpg`,
        rationale: authorization, priorInventory: prior,
        previousTwentyInventory: { file: oldTwentyFile, sha256: hash(oldTwentyBytes) },
        priorWorkflowRunId: "e5c86fbf-d266-4fa6-8537-3d5dbe94b79a",
        designRevisionId: amendment.id, roundId: round.id,
        preservedAttemptCounts: amendment.preserved.map(({ imageId, attemptsUsed, noProgress }) => ({ imageId, attemptsUsed, noProgress })),
    };
    await immutable(configurationArtifact, json(configuration));
    return { configurationArtifact, designRevisionId: amendment.id, specificationRevision: project.specificationRevision };
}

export function configureFocus(configuration) {
    assert.equal(configuration.definitions.length, 5);
    assert.equal(configuration.scenarioCount, 20);
    assert(configuration.inventoryName.includes(configuration.designRevisionId));
    coordinator.configureScope(configuration);
}
