import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { createWorkbench } from "./core.mjs";
import { FoundryProvider } from "./foundry.mjs";
import { createController, startCanvasServer } from "./server.mjs";

function pngFixture() {
    const chunk = (name, data) => {
        const payload = Buffer.concat([Buffer.from(name), data]);
        let crc = 0xffffffff;
        for (const byte of payload) {
            crc ^= byte;
            for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
        }
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        const checksum = Buffer.alloc(4);
        checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
        return Buffer.concat([length, payload, checksum]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(1024, 0);
    header.writeUInt32BE(1024, 4);
    header[8] = 8;
    header[9] = 6;
    return Buffer.concat([
        Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header),
        chunk("IDAT", deflateSync(Buffer.alloc((1024 * 4 + 1) * 1024))),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

test("real service, HTTP drafts, notification, image lineage and material handoff compose correctly", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "workbench-integration-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const provider = new FoundryProvider({ root });
    const requests = [];
    const buffer = pngFixture();
    provider.generate = async (input) => {
        requests.push(input);
        return { buffer, extension: "png", width: 1024, height: 1024, usage: {}, requestId: "mock-no-paid-api" };
    };
    let workbench = await createWorkbench({ root, provider });
    let project = await workbench.openProject({ projectId: "integration-city", title: "Mock integration", brief: "An original three-city world.", aiTestMode: true });
    const variants = (referenceIds = []) => Array.from({ length: 5 }, (_, index) => ({
        title: `Version ${index + 1}`, prompt: `Distinct direction ${index + 1} for an original city world.`, referenceIds,
    }));
    project = await workbench.planRound(project.projectId, {
        expectedRevision: project.revision, kind: "exploration", rationale: "Five mock directions.",
        settings: { size: "1024x1024", quality: "high" }, variants: variants(),
    });
    project = await workbench.generateRound(project.projectId, { roundId: project.rounds[0].id });
    assert(project.rounds[0].variants.every((image) => image.imagePath), JSON.stringify(project.rounds[0].variants.map(({ status, error }) => ({ status, error }))));
    const ratings = project.rounds[0].variants.map((image, index) => ({ imageId: image.id, score: index === 0 ? 8 : null, likes: "Stable shape", dislikes: "", selected: index === 0 }));
    project = await workbench.saveFeedbackDraft(project.projectId, { expectedRevision: project.revision, roundId: project.rounds[0].id, ratings, overall: "Keep silhouette clarity." });
    workbench = await createWorkbench({ root, provider });
    project = await workbench.getState(project.projectId);
    assert.equal(project.feedbackDrafts[project.rounds[0].id].ratings[0].score, 8);
    const notifications = [];
    const controller = createController({ root, workbench, provider, notify: async (input) => { notifications.push(input); return "mock-message"; } });
    const server = await startCanvasServer({ panel: { projectId: project.projectId }, workbench, provider, controller });
    t.after(() => server.close());
    const collision = await fetch(`${server.url}api/create`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: project.projectId, title: "Different brief", brief: "Do not replace the existing project." }),
    });
    assert.equal(collision.status, 409);
    assert.equal((await collision.json()).code, "project_exists");
    assert.equal(notifications.length, 0);
    assert.equal((await workbench.getState(project.projectId)).title, "Mock integration");
    const post = async (route, body) => {
        const response = await fetch(`${server.url}api/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const result = await response.json();
        assert.equal(response.status, 200, JSON.stringify(result));
        return result;
    };
    const submitted = await post("feedback", {
        expectedRevision: project.revision, roundId: project.rounds[0].id,
        ratings: ratings.map((rating) => ({ ...rating, score: rating.score ?? 7 })),
        overall: "Approved only in a mock integration test.", decision: "approve-direction",
    });
    project = submitted.project;
    assert.equal(project.phase, "materials");
    assert.equal(notifications.length, 1);
    assert.equal(project.feedback[0].actor, "human");
    project = await workbench.saveSpecification(project.projectId, {
        expectedRevision: project.revision,
        styleGuide: "A clear, geometrically coherent miniature world.",
        scene: { schemaVersion: 1, entities: [{ id: "beacon", position: [0, 0, 0] }] },
        scenarios: [{ id: "overview", camera: { position: [20, 20, 20], target: [0, 0, 0] } }],
        acceptance: { intent: "Readable silhouettes and working cameras", humanApprovalRequired: true },
    });
    project = await workbench.planRound(project.projectId, {
        expectedRevision: project.revision, kind: "materials", rationale: "Preserve selected geometry across five views.",
        settings: { size: "1024x1024", quality: "high" },
        variants: variants(project.approvedDirectionIds),
    });
    const materialRoundId = project.rounds.at(-1).id;
    project = await workbench.generateRound(project.projectId, { roundId: materialRoundId });
    assert.equal(requests.length, 10);
    assert(requests.slice(5).every((request) => request.references.length === 1));
    project = await workbench.recordFeedback(project.projectId, {
        expectedRevision: project.revision, roundId: materialRoundId, actor: "ai-test",
        ratings: project.rounds.at(-1).variants.map((image) => ({ imageId: image.id, score: 8, selected: true })),
        overall: "Mock material approval, not a human acceptance of software.", decision: "approve-materials",
    });
    assert.equal(project.phase, "handoff");
    assert.equal(project.approvedMaterialIds.length, 5);
    assert.equal((await controller.state(project.projectId)).framework, null);
});
