import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { createController, startCanvasServer } from "./server.mjs";

const require = createRequire(new URL("../../../tools/ui-framework-tools/package.json", import.meta.url));
let chromium;
try {
    ({ chromium } = require("@playwright/test"));
} catch (error) {
    throw new Error("Browser tests need the shared dev dependencies. Run npm ci in tools\\ui-framework-tools using the approved registry.", { cause: error });
}
const repo = fileURLToPath(new URL("../../../", import.meta.url));
const root = await mkdtemp(join(tmpdir(), "design-workbench-browser-"));
const evidence = join(repo, ".design-workbench", "validation");
await mkdir(evidence, { recursive: true });
const imagePath = join(root, "image.png");
await writeFile(imagePath, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQf8AAAAASUVORK5CYII=", "base64"));
const variants = Array.from({ length: 5 }, (_, index) => ({
    id: `image-${index + 1}`, title: `Direction ${index + 1}`, prompt: `Original city composition ${index + 1}`,
    referenceIds: [], status: "complete", imagePath,
}));
const settings = { model: "mock-provider-not-foundry", size: "3840x2160", quality: "max" };
let project = {
    schemaVersion: 1, projectId: "browser-test", title: "City design <script>window.bad=true</script>",
    brief: "A browser interaction fixture, not AI-generated artwork.", aiTestMode: true,
    revision: 1, phase: "exploration", rounds: [{ id: "round-1", kind: "exploration", status: "complete", rationale: "Five deliberate directions.", settings, variants }],
    feedback: [], feedbackDrafts: {}, approvedDirectionIds: [], approvedMaterialIds: [], specification: null,
};
const deliveries = [];
let createdProject;
const workbench = {
    getState: async (projectId) => structuredClone(projectId === project.projectId ? project : createdProject),
    resolveImage: async (_projectId, imageId) => {
        assert(variants.some((variant) => variant.id === imageId));
        return imagePath;
    },
    resolveAttempt: async (_projectId, imageId, attemptId) => {
        assert(variants.some((variant) => variant.id === imageId));
        assert.equal(attemptId, "attempt-original");
        return imagePath;
    },
    stopAgentReview: async (_projectId, input) => {
        assert.equal(input.expectedRevision, project.revision);
        assert.equal(input.roundId, "round-1");
        Object.assign(project.rounds[0].agentReview, { status: "cancelled", reason: input.reason });
        project.revision++;
        return structuredClone(project);
    },
    saveFeedbackDraft: async (_projectId, input) => {
        assert.equal(input.expectedRevision, project.revision);
        project.feedbackDrafts[input.roundId] = input;
        project.revision++;
        return structuredClone(project);
    },
    recordFeedback: async (_projectId, input) => {
        assert.equal(input.expectedRevision, project.revision);
        assert.equal(input.ratings.length, 5);
        assert.equal(input.actor, "human");
        project.feedback.push({ id: "feedback-1", ...input });
        project.revision++;
        if (input.decision === "approve-direction") {
            project.phase = "materials";
            project.approvedDirectionIds = input.ratings.filter((rating) => rating.selected).map((rating) => rating.imageId);
        }
        return structuredClone(project);
    },
    approveMaterialCampaign: async (_projectId, input) => {
        assert.equal(input.expectedRevision, project.revision);
        assert.equal(input.actor, "human");
        assert.equal(input.source, "local-browser");
        assert.equal(input.materialsConfirmed, true);
        assert.equal(input.reviewedImages.length, 5);
        assert(input.reviewedImages.every((image) => image.attemptId && image.imageHash));
        project.feedback.push({ id: "feedback-campaign-mock", ...input, ratings: [],
            decision: "approve-materials", overall: "Mock browser confirmation only." });
        project.approvedMaterialIds = input.reviewedImages.map((image) => image.imageId);
        project.phase = "handoff";
        project.revision++;
        return structuredClone(project);
    },
    openProject: async (input) => {
        createdProject = { ...project, ...input, rounds: [], feedback: [], feedbackDrafts: {}, revision: 1, phase: "exploration" };
        return structuredClone(createdProject);
    },
};
const provider = { settings, preflight: async () => ({ mode: "mock", authenticated: true }) };
const frameworkPath = join(root, ".design-workbench", "projects", project.projectId, "implementation", "run.json");
let framework;
let contractProposal;
let proposalHash;
const approvals = [];
const contractApprovals = [];
const saveFramework = async () => {
    await mkdir(dirname(frameworkPath), { recursive: true });
    await writeFile(frameworkPath, JSON.stringify(framework));
};
const controller = createController({
    workbench, provider, root, notify: async (event) => { deliveries.push(event); return "test-message"; },
    recordApproval: async (input) => {
        assert.equal(input.actor, "human");
        assert.equal(input.source, "local-browser");
        assert.equal(input.expectedRevision, framework.revision);
        assert.equal(input.expectedProjectRevision, project.revision);
        assert.equal(input.expectedArtifactHash, framework.cycles[0].artifactHash);
        assert.equal(input.expectedAcceptanceHash, framework.acceptanceHash);
        assert.equal(input.handsOnConfirmed, true);
        assert.deepEqual(input.handsOnScenarios, ["orbit", "selection"]);
        approvals.push(input);
        framework.status = "DONE";
        framework.revision++;
        await saveFramework();
    },
    approveContract: async (input) => {
        assert.equal(input.actor, "human");
        assert.equal(input.source, "local-browser");
        assert.equal(input.proposalId, contractProposal.proposalId);
        assert.equal(input.expectedProposalHash, proposalHash);
        assert.equal(input.expectedSourceSpecificationHash, contractProposal.sourceSpecificationHash);
        assert.equal(input.calibrationConfirmed, true);
        assert.equal(input.guardsConfirmed, true);
        contractApprovals.push(input);
        await writeFile(join(dirname(frameworkPath), "framework-acceptance.json"), JSON.stringify({
            status: "APPROVED", contract: contractProposal.contract,
            approval: { actor: "human", source: "local-browser", approvedAt: new Date().toISOString() },
        }));
    },
});
const panel = { projectId: project.projectId };
const connection = await startCanvasServer({ panel, controller, workbench, provider });
let browser;
try {
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(connection.url);
    await page.locator(".card").last().waitFor();
    assert.equal(await page.locator(".card").count(), 5);
    assert.equal(await page.evaluate(() => window.bad), undefined);
    await page.getByRole("button", { name: "Submit & generate next five" }).click();
    await page.getByRole("status").filter({ hasText: "Give each of the five images" }).waitFor();
    for (let index = 1; index <= 5; index++) {
        await page.getByRole("spinbutton", { name: `Direction ${index} score` }).fill(String(index + 4));
    }
    await page.getByRole("textbox", { name: "Direction 1: What works" }).fill("Keep the landmark silhouettes.");
    await page.getByRole("textbox", { name: "Overall guidance" }).fill("Make the scene coherent across camera angles.");
    await page.getByRole("checkbox", { name: "Select Direction 1 as reference" }).check();
    await page.getByRole("checkbox", { name: "Select Direction 3 as reference" }).check();
    await page.getByRole("button", { name: "Compare selected" }).click();
    assert.equal(await page.locator("#viewer-images img").count(), 2);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("button", { name: "Save feedback draft" }).click();
    await page.getByRole("status").filter({ hasText: "draft saved" }).waitFor();
    await page.reload();
    await page.locator(".card").last().waitFor();
    assert.equal(await page.getByRole("spinbutton", { name: "Direction 1 score" }).inputValue(), "5");
    assert.equal(await page.getByRole("textbox", { name: "Direction 1: What works" }).inputValue(), "Keep the landmark silhouettes.");
    await page.screenshot({ path: join(evidence, "canvas-desktop.png"), fullPage: true });
    await page.setViewportSize({ width: 420, height: 900 });
    await page.screenshot({ path: join(evidence, "canvas-side-panel.png"), fullPage: true });
    const overflow = await page.evaluate(() => ({
        fits: document.documentElement.scrollWidth <= innerWidth,
        elements: [...document.querySelectorAll("main *")].filter((element) => element.getBoundingClientRect().right > innerWidth).map((element) => `${element.tagName}#${element.id}.${element.className}`),
    }));
    assert.equal(overflow.fits, true, JSON.stringify(overflow.elements));
    await page.getByRole("button", { name: "Approve direction & develop views" }).click();
    await page.getByRole("heading", { name: "Recorded human feedback" }).waitFor();
    assert.equal(deliveries.length, 1);
    assert.equal(project.phase, "materials");
    assert.deepEqual(project.approvedDirectionIds, ["image-1", "image-3"]);
    await page.getByRole("button", { name: "New project", exact: true }).click();
    await page.getByRole("textbox", { name: "Project title", exact: true }).fill("My next city");
    await page.getByRole("textbox", { name: "What do you want to build?" }).fill("An original miniature harbor city interface.");
    await page.getByRole("button", { name: "Create & explore five directions" }).click();
    await page.getByRole("status").filter({ hasText: 'Project "my-next-city" saved' }).waitFor();
    assert.equal(createdProject.aiTestMode, false);
    assert.equal(createdProject.projectId, "my-next-city");
    assert.equal(panel.projectId, "browser-test");
    assert.equal(deliveries.length, 2);
    project.phase = "handoff";
    project.revision++;
    contractProposal = {
        schemaVersion: 1, proposalId: "contract-11111111-1111-4111-8111-111111111111",
        status: "DRAFT", sourceSpecificationHash: "c".repeat(64),
        contract: {
            intent: "Synthetic browser contract, not a real calibration or approval.",
            visual: { minimumScore: 85, calibration: { status: "pending", examples: [
                { id: "image-1", imageHash: "d".repeat(64), score: 50, reason: "Synthetic low anchor." },
                { id: "image-3", imageHash: "e".repeat(64), score: 90, reason: "Synthetic high anchor." },
            ] } },
        }, scenarios: [{ id: "orbit", kind: "held-out" }],
    };
    const proposalBytes = JSON.stringify(contractProposal);
    proposalHash = createHash("sha256").update(proposalBytes).digest("hex");
    await mkdir(join(dirname(frameworkPath), "contract-proposals"), { recursive: true });
    await writeFile(join(dirname(frameworkPath), "contract-proposals", `${contractProposal.proposalId}.json`), proposalBytes);
    await writeFile(join(dirname(frameworkPath), "workbench-proposal.json"), JSON.stringify({
        proposalId: contractProposal.proposalId, sha256: proposalHash,
        sourceSpecificationHash: contractProposal.sourceSpecificationHash,
    }));
    await page.getByRole("button", { name: "Reload saved state" }).click();
    await page.getByRole("heading", { name: "Framework acceptance contract" }).waitFor();
    assert.equal(await page.locator("#contract-images img").count(), 2);
    assert.equal(await page.locator("#contract-approval-controls").isVisible(), false);
    assert.equal((await page.request.post(`${connection.url}api/approve-contract`, { data: {} })).status(), 400);
    assert.equal(contractApprovals.length, 0);
    project.aiTestMode = false;
    project.revision++;
    await page.getByRole("button", { name: "Reload saved state" }).click();
    const approveContract = page.getByRole("button", { name: "Approve checks & start framework loop", exact: true });
    await approveContract.waitFor();
    assert.equal(await approveContract.isDisabled(), true);
    await page.getByRole("checkbox", { name: "I inspected the calibration examples", exact: false }).check();
    assert.equal(await approveContract.isDisabled(), true);
    await page.getByRole("checkbox", { name: "I approve the required checks", exact: false }).check();
    await approveContract.click();
    await page.getByRole("status").filter({ hasText: "Framework checks approved" }).waitFor();
    assert.equal(contractApprovals.length, 1);
    assert.equal(deliveries.length, 3);
    project.aiTestMode = true;
    project.revision++;
    framework = {
        revision: 1, projectRevision: project.revision, status: "AWAITING_HUMAN_APPROVAL",
        acceptanceHash: "b".repeat(64), cycles: [{ artifactHash: "a".repeat(64) }],
        contract: { humanScenarios: [{ id: "orbit", description: "Orbit and zoom the real world." }, { id: "selection", description: "Select landmarks with pointer and keyboard." }] },
    };
    await saveFramework();
    await page.getByRole("button", { name: "Reload saved state" }).click();
    await page.getByRole("heading", { name: "Reference package ready" }).waitFor();
    assert.equal(await page.locator("#human-approval").isVisible(), false);
    assert.equal((await page.request.post(`${connection.url}api/approve-framework`, { data: {} })).status(), 400);
    assert.equal(approvals.length, 0);
    project.aiTestMode = false;
    project.revision++;
    framework.projectRevision = project.revision;
    await saveFramework();
    await page.getByRole("button", { name: "Reload saved state" }).click();
    await page.getByRole("heading", { name: "Final hands-on review" }).waitFor();
    const approve = page.getByRole("button", { name: "Approve this verified framework", exact: true });
    assert.equal(await approve.isDisabled(), true);
    await page.getByRole("checkbox", { name: "orbit: Orbit and zoom the real world." }).check();
    await page.getByRole("checkbox", { name: "selection: Select landmarks with pointer and keyboard." }).check();
    assert.equal(await approve.isDisabled(), true);
    await page.getByRole("checkbox", { name: "I personally tested this build", exact: false }).check();
    await approve.click();
    await page.getByRole("status").filter({ hasText: "hands-on approval has been recorded" }).waitFor();
    assert.equal(approvals.length, 1);
    assert.equal(framework.status, "DONE");
    assert.equal(await page.locator("#human-approval").isVisible(), false);
    project.phase = "exploration";
    project.feedback = [];
    project.feedbackDrafts = {};
    project.rounds[0].agentReview = {
        criteria: [{ id: "readability", passCondition: "The primary action is readable." }],
        evidence: [], status: "awaiting-review", maxAttemptsPerVariant: 5, noProgressLimit: 3,
    };
    variants[0].reviewStatus = "awaiting-review";
    variants[0].successfulAttemptId = "attempt-original";
    variants[0].sha256 = "a".repeat(64);
    variants[0].attempts = [{ id: "attempt-original", number: 1, status: "succeeded", sha256: variants[0].sha256 }];
    project.revision++;
    await page.getByRole("button", { name: "Reload saved state" }).click();
    await page.getByRole("heading", { name: "Agent image review - not human approval" }).waitFor();
    assert.equal(await page.locator("#feedback-panel").isVisible(), false);
    assert.equal(await page.getByRole("spinbutton", { name: "Direction 1 score" }).isDisabled(), true);
    await page.locator(".card").first().getByText("Saved image attempts", { exact: true }).click();
    await page.getByRole("button", { name: "Inspect attempt 1", exact: true }).click();
    assert.match(await page.locator("#viewer-images img").getAttribute("src"), /api\/attempt\/image-1\/attempt-original/);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    project.rounds[0].agentReview.status = "capped";
    variants[0].reviewStatus = "capped";
    variants[0].reviewReason = "attempt-limit";
    variants[0].agentReviews = [{
        id: "review-mock", actor: "agent-review", verdict: "needs-repair",
        attemptId: "attempt-original", imageHash: variants[0].sha256,
        results: [{ checkId: "readability", status: "fail", observation: "Synthetic failed check; not a real review.", evidenceIds: ["generated-image"] }],
    }];
    project.revision++;
    await page.getByRole("button", { name: "Reload saved state" }).click();
    await page.waitForFunction(() => document.querySelector("#agent-review-status").textContent.startsWith("capped"));
    assert.equal(await page.locator("#feedback-panel").isVisible(), true);
    assert.equal(await page.locator("#stop-review").isVisible(), false);
    assert.match(await page.locator(".agent-result").first().textContent(), /capped/);
    assert.equal(await page.getByRole("spinbutton", { name: "Direction 1 score" }).inputValue(), "");
    assert.equal(project.feedback.length, 0);
    await page.getByText("Current agent findings & evidence (not your ratings)", { exact: true }).waitFor();
    variants[0].successfulAttemptId = "attempt-replacement";
    project.revision++;
    await page.getByRole("button", { name: "Reload saved state" }).click();
    await page.getByText("Previous attempt findings - not a review of this image", { exact: true }).waitFor();
    assert.equal(await page.getByText("Current agent findings & evidence (not your ratings)", { exact: true }).count(), 0);
    variants[0].successfulAttemptId = "attempt-original";
    variants[0].sha256 = "b".repeat(64);
    project.revision++;
    await page.reload();
    await page.getByText("Previous attempt findings - not a review of this image", { exact: true }).waitFor();
    assert.equal(await page.getByText("Previous attempt findings - not a review of this image", { exact: true }).count(), 1);
    assert.equal(await page.getByText("Current agent findings & evidence (not your ratings)", { exact: true }).count(), 0);
    variants[0].sha256 = "a".repeat(64);
    variants[0].agentReviews.push({
        id: "review-regression", actor: "agent-review", verdict: "needs-repair",
        attemptId: "attempt-replacement", imageHash: "b".repeat(64), results: [],
    });
    variants[0].presentation = { selection: "best-reviewed", attemptId: "attempt-original",
        reviewId: "review-mock", passedChecks: 0, totalChecks: 1 };
    project.revision++;
    await page.getByRole("button", { name: "Reload saved state" }).click();
    await page.getByText("Showing best reviewed attempt 1:", { exact: false }).waitFor();
    await page.getByText("Current agent findings & evidence (not your ratings)", { exact: true }).click();
    assert.match(await page.locator(".card").first().locator("details").filter({ hasText: "Current agent findings" }).textContent(), /review-mock/);
    assert.equal(await page.getByRole("spinbutton", { name: "Direction 1 score" }).inputValue(), "");
    project.rounds[0].agentReview.status = "awaiting-review";
    project.revision++;
    await page.getByRole("button", { name: "Reload saved state" }).click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Stop agent review", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Agent review stopped" }).waitFor();
    assert.equal(project.rounds[0].agentReview.status, "cancelled");
    assert.equal(await page.locator("#feedback-panel").isVisible(), true);
    assert.equal(deliveries.length, 3);
    project.materialCampaign = {
        id: "campaign-mock", title: "Fifteen numbered screens", maxAttemptsPerVariant: 25, noProgressLimit: 4,
        scenarios: Array.from({ length: 15 }, (_, index) => ({
            number: index + 1, scenarioId: `scenario-${index + 1}`, title: `Scenario ${index + 1}`,
            purpose: "Mock business purpose.", composition: "Mock contextual controls.", executiveDecisions: "Mock CFO decision.",
        })),
    };
    project.rounds[0].campaignId = project.materialCampaign.id;
    variants.forEach((variant, index) => {
        variant.scenarioId = `scenario-${index + 1}`;
        variant.attempts ??= [];
    });
    variants[0].agentReviews = [variants[0].agentReviews[0]];
    variants[0].imagePath = null;
    variants[0].status = "pending";
    variants[0].reviewStatus = "awaiting-generation";
    project.revision++;
    await page.getByRole("button", { name: "Reload saved state" }).click();
    await page.getByRole("heading", { name: "Fifteen numbered screens", exact: true }).waitFor();
    assert.equal(await page.locator(".overview-card").count(), 15);
    assert.equal(await page.locator(".overview-card input").count(), 0);
    assert.equal(await page.locator(".overview-card img").count(), 5);
    assert.match(await page.locator("#material-overview-status").textContent(), /5 \/ 15.*25 total paid.*4 consecutive/);
    await page.getByRole("button", { name: "Inspect screen 1: Scenario 1", exact: true }).click();
    assert.match(await page.locator("#viewer-images img").getAttribute("src"), /api\/attempt\/image-1\/attempt-original/);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    assert.equal(project.feedback.length, 0);
    assert.equal(await page.locator("#campaign-approval").isVisible(), false);
    project.aiTestMode = false;
    project.phase = "materials";
    project.feedbackDrafts = {};
    project.materialCampaign.scenarios = project.materialCampaign.scenarios.slice(0, 5);
    project.rounds[0].kind = "materials";
    project.rounds[0].agentReview.status = "capped";
    variants.forEach((variant, index) => Object.assign(variant, {
        status: "succeeded", imagePath, successfulAttemptId: "attempt-original", sha256: `${index + 1}`.repeat(64),
    }));
    project.revision++;
    await page.getByRole("button", { name: "Reload saved state" }).click();
    const materialButton = page.getByRole("button", { name: "Approve all 5 material references", exact: true });
    await page.locator("#campaign-approval").waitFor({ state: "visible" });
    assert.equal(await page.locator("#campaign-approval").isVisible(), true);
    assert.equal(await materialButton.isDisabled(), true);
    await page.locator("#materials-confirmed").check();
    await page.getByRole("button", { name: "Reload saved state" }).click();
    assert.equal(await page.locator("#materials-confirmed").isChecked(), true);
    assert.equal(await materialButton.isEnabled(), true);
    await materialButton.click();
    await page.getByRole("status").filter({ hasText: "Complete reference set approved without numeric ratings" }).waitFor();
    assert.equal(project.phase, "handoff");
    assert.equal(project.approvedMaterialIds.length, 5);
    assert.deepEqual(project.feedback.at(-1).ratings, []);
    assert.equal(await page.locator("#campaign-approval").isVisible(), false);
    assert.deepEqual(errors, []);
    const report = { status: "PASS", at: new Date().toISOString(), checks: ["five cards", "safe text rendering", "score validation", "comparison", "persisted draft reload", "desktop/side-panel layout", "human feedback notification", "fresh project", "visible calibration and contract-review confirmations", "AI/human contract provenance separation", "AI pilot final-approval rejection", "human checklist and build-bound approval", "optional agent-review visibility and human-rating gate", "original-attempt inspection", "capped failure is not a pass or human score", "explicit review cancellation", "fifteen numbered scenario cards without required ratings", "campaign enlargement binds the saved image", "complete campaign browser approval without fabricated scores", "same-revision refresh preserves human confirmation"], provider: "mock", liveFoundry: "NOT_RUN", humanApproval: "synthetic test only; no real project was approved" };
    await writeFile(join(evidence, "canvas-smoke.json"), JSON.stringify(report, null, 2));
    process.stdout.write(`${JSON.stringify(report)}\n`);
} finally {
    if (browser) await browser.close();
    await connection.close();
    await rm(root, { recursive: true, force: true });
}
