import assert from "node:assert/strict";
import test from "node:test";
import { summarizeFramework, summarizeMaterialOverview, summarizeState } from "./summary.mjs";

test("campaign overview keeps the best reviewed image during pending repairs without changing history", () => {
    const project = {
        materialCampaign: { id: "campaign-1", scenarios: [{ number: 1, scenarioId: "screen-1" }, { number: 2, scenarioId: "screen-2" }] },
        rounds: [{ campaignId: "campaign-1", variants: [{
            id: "image-1", scenarioId: "screen-1", status: "pending", imagePath: null, reviewStatus: "awaiting-generation",
            attempts: [
                { id: "attempt-1", number: 1, status: "succeeded", sha256: "a".repeat(64) },
                { id: "attempt-2", number: 2, status: "succeeded", sha256: "b".repeat(64) },
            ],
            agentReviews: [
                { id: "review-1", attemptId: "attempt-1", imageHash: "a".repeat(64), results: [{ status: "pass" }, { status: "fail" }] },
                { id: "review-2", attemptId: "attempt-2", imageHash: "b".repeat(64), results: [{ status: "fail" }, { status: "fail" }] },
            ],
        }] }],
    };
    const before = JSON.stringify(project);
    const overview = summarizeMaterialOverview(project);
    assert.equal(overview[0].bestReviewed.attemptId, "attempt-1");
    assert.equal(overview[0].bestReviewed.passedChecks, 1);
    assert.equal(overview[0].status, "awaiting-generation");
    assert.equal(overview[0].attemptsUsed, 2);
    assert.equal(overview[1].status, "not-generated");
    assert.equal(overview[1].bestReviewed, null);
    assert.equal(JSON.stringify(project), before);
    assert.deepEqual(summarizeMaterialOverview({}), []);
});

test("absent and not-yet-started framework cycles have explicit empty summaries", () => {
    assert.equal(summarizeFramework(null), null);
    const summary = summarizeFramework({ id: "run-1", status: "RUNNING", cycles: [] });
    assert.equal(summary.cyclesStarted, 0);
    assert.equal(summary.latestCycle, null);
    assert.deepEqual(summary.cycleHistory, []);
});

test("framework summary keeps exact current evidence and stopping state without repeated large inventories", () => {
    const binding = { runId: "run-1", cycle: 25, artifactHash: "a".repeat(64) };
    const run = {
        id: "run-1", projectId: "city", revision: 101, projectRevision: 39,
        aiTestMode: true, status: "CAPPED", reason: { code: "CYCLE_LIMIT" },
        startedAt: "2026-09-14T18:00:00Z",
        limits: { maxCycles: 25, maxElapsedHours: 6 },
        acceptanceHash: "b".repeat(64), inputHash: "c".repeat(64),
        contract: { large: "contract".repeat(20000) },
        references: [{ large: "reference".repeat(20000) }],
        noProgress: 2, bestScore: 82, bestFunctionalFailures: 0,
        checks: { functional: "PASS", visual: "FAIL", human: "NOT_RUN" },
        humanApproval: null,
        cycles: Array.from({ length: 25 }, (_, i) => ({
            number: i + 1, status: "EVALUATED",
            artifactFiles: [{ large: "inventory".repeat(20000) }],
            binding: { ...binding, cycle: i + 1 },
            evidence: { captures: { path: `evaluations/${i + 1}/captures.json`, sha256: "d".repeat(64) } },
            judgePacket: { path: `evaluations/${i + 1}/blind-judge-packet.json`, sha256: "e".repeat(64) },
            evaluation: { path: `evaluations/${i + 1}/evaluation.json`, sha256: "f".repeat(64) },
            result: { score: 82, functional: "PASS", visual: "FAIL" },
        })),
    };
    const before = JSON.stringify(run);
    const summary = summarizeFramework(run);
    assert.equal(summary.status, "CAPPED");
    assert.deepEqual(summary.reason, run.reason);
    assert.deepEqual(summary.limits, run.limits);
    assert.equal(summary.cyclesStarted, 25);
    assert.equal(summary.cycleHistory.length, 25);
    assert.deepEqual(summary.latestCycle.binding, binding);
    assert.deepEqual(summary.latestCycle.evidence, run.cycles[24].evidence);
    assert.deepEqual(summary.latestCycle.judgePacket, run.cycles[24].judgePacket);
    assert.deepEqual(summary.latestCycle.evaluation, run.cycles[24].evaluation);
    assert.deepEqual(summary.checks, run.checks);
    assert.equal(summary.humanApproval, null);
    assert.equal("contract" in summary, false);
    assert.equal("references" in summary, false);
    assert.equal("artifactFiles" in summary.latestCycle, false);
    assert(JSON.stringify(summary).length < 12000);
    assert.equal(JSON.stringify(run), before);
});

test("state summary preserves controller notifications, settings and approval boundaries", () => {
    const state = {
        project: {
            projectId: "city", revision: 39, phase: "handoff", aiTestMode: true,
            rounds: [], feedback: [], approvedDirectionIds: ["direction"],
            approvedMaterialIds: ["material"], specification: { large: "specification" },
        },
        framework: null,
        frameworkProposal: { id: "proposal-1", status: "DRAFT" },
        frameworkContractApproval: null,
        notifications: [{ id: "notice-1", status: "unknown" }],
        settings: { deployment: "selected-model" },
    };
    const summary = summarizeState(state);
    assert.equal(summary.project.specificationSaved, true);
    assert.equal("specification" in summary.project, false);
    assert.deepEqual(summary.frameworkProposal, state.frameworkProposal);
    assert.equal(summary.frameworkContractApproval, null);
    assert.deepEqual(summary.notifications, state.notifications);
    assert.deepEqual(summary.settings, state.settings);
    assert.equal(state.project.specification.large, "specification");
});

test("contract summary preserves draft and approval identities without duplicating the rubric", () => {
    const contract = { visual: { calibration: { status: "pending" } } };
    const scenarios = [{ id: "overview", viewport: [3840, 2160] }];
    const proposal = { proposalId: "proposal-1", status: "DRAFT", sha256: "a".repeat(64), contract, scenarios };
    const approval = {
        proposalId: "proposal-1", status: "APPROVED", sourceSpecificationHash: "b".repeat(64),
        approval: { actor: "ai-test", calibrationConfirmed: true, guardsConfirmed: true },
        contract, scenarios,
    };
    const state = {
        project: { projectId: "city", rounds: [], feedback: [] }, framework: null,
        frameworkProposal: proposal, frameworkContractApproval: approval,
    };
    const summary = summarizeState(state);
    assert.equal(summary.frameworkProposal.status, "DRAFT");
    assert.equal(summary.frameworkProposal.sha256, proposal.sha256);
    assert.equal(summary.frameworkContractApproval.status, "APPROVED");
    assert.equal(summary.frameworkContractApproval.sourceSpecificationHash, approval.sourceSpecificationHash);
    assert.deepEqual(summary.frameworkContractApproval.approval, approval.approval);
    assert.equal("contract" in summary.frameworkProposal, false);
    assert.equal("scenarios" in summary.frameworkContractApproval, false);
    assert.equal(state.frameworkProposal.contract, contract);
    assert.equal(state.frameworkContractApproval.scenarios, scenarios);
});

test("summary exposes review stopping state, exact current attempts and latest agent findings separately from human feedback", () => {
    const review = { id: "review-1", actor: "agent-review", attemptId: "attempt-5", imageHash: "a".repeat(64), verdict: "needs-repair" };
    const state = {
        project: {
            projectId: "studio", rounds: [{
                id: "round-1", agentReview: { status: "capped", maxAttemptsPerVariant: 5, noProgressLimit: 3 },
                variants: [{ id: "image-1", successfulAttemptId: "attempt-5", sha256: review.imageHash,
                    attempts: [{}, {}, {}, {}, {}], reviewStatus: "capped", reviewReason: "attempt-limit", noProgress: 0,
                    agentReviews: [review] }],
            }], feedback: [], approvedDirectionIds: [], approvedMaterialIds: [],
        }, framework: null,
    };
    const summary = summarizeState(state);
    assert.equal(summary.project.rounds[0].agentReview.status, "capped");
    assert.equal(summary.project.rounds[0].variants[0].attemptsUsed, 5);
    assert.equal(summary.project.rounds[0].variants[0].successfulAttemptId, "attempt-5");
    assert.deepEqual(summary.project.rounds[0].variants[0].latestAgentReview, review);
    assert.equal(summary.project.rounds[0].variants[0].latestAgentReviewIsCurrent, true);
    assert.equal(summary.project.latestFeedback, null);
    assert.deepEqual(summary.project.approvedDirectionIds, []);
    const variant = state.project.rounds[0].variants[0];
    variant.successfulAttemptId = "attempt-6";
    assert.equal(summarizeState(state).project.rounds[0].variants[0].latestAgentReviewIsCurrent, false);
    variant.successfulAttemptId = review.attemptId;
    variant.sha256 = "b".repeat(64);
    assert.equal(summarizeState(state).project.rounds[0].variants[0].latestAgentReviewIsCurrent, false);
    variant.sha256 = review.imageHash;
    variant.agentReviews.push({ ...review, id: "review-2", attemptId: "attempt-6" });
    variant.presentation = { selection: "best-reviewed", attemptId: review.attemptId, reviewId: review.id };
    const restored = summarizeState(state).project.rounds[0].variants[0];
    assert.equal(restored.latestAgentReviewIsCurrent, false);
    assert.equal(restored.currentAgentReview.id, review.id);
    assert.equal(restored.presentation.attemptId, review.attemptId);
    variant.agentReviews = [];
    const unreviewed = summarizeState(state).project.rounds[0].variants[0];
    assert.equal(unreviewed.latestAgentReviewIsCurrent, false);
    assert.equal(unreviewed.latestAgentReview, null);
    assert.equal(unreviewed.currentAgentReview, null);
});
