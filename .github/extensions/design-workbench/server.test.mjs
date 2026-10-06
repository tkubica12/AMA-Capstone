import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { get } from "node:http";
import { createController, startCanvasServer } from "./server.mjs";

async function fixture(t, notify = async () => "message-1") {
    const root = await mkdtemp(join(tmpdir(), "workbench-http-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    let project = {
        projectId: "test-city", title: "Test <script>alert(1)</script>", brief: "A city",
        revision: 1, phase: "exploration", rounds: [{ id: "round-1", variants: Array.from({ length: 5 }, () => ({ status: "pending" })) }], feedback: [], aiTestMode: false,
    };
    const directory = join(root, ".design-workbench", "projects", project.projectId);
    await mkdir(directory, { recursive: true });
    const image = join(directory, "example.png");
    await writeFile(image, Buffer.from("89504e470d0a1a0a", "hex"));
    const calls = [];
    const workbench = {
        getState: async () => structuredClone(project),
        resolveImage: async (_id, imageId) => {
            if (imageId !== "known-image") throw new Error("Unknown image.");
            return image;
        },
        resolveAttempt: async (_id, imageId, attemptId) => {
            if (imageId !== "known-image" || attemptId !== "known-attempt") throw new Error("Unknown attempt.");
            return image;
        },
        openProject: async (input) => { calls.push(["create", input]); project = { ...project, ...input }; return project; },
        saveFeedbackDraft: async (_id, input) => { calls.push(["draft", input]); return project; },
        recordFeedback: async (_id, input) => {
            calls.push(["feedback", input]);
            if (input.expectedRevision !== project.revision) throw Object.assign(new Error("Stale revision."), { code: "revision_conflict" });
            project.revision += 1;
            project.feedback.push({ id: `feedback-${project.revision}`, ...input });
            return structuredClone(project);
        },
        approveMaterialCampaign: async (_id, input) => {
            calls.push(["materials", input]);
            if (input.expectedRevision !== project.revision) throw Object.assign(new Error("Stale revision."), { code: "revision_conflict" });
            project.revision += 1;
            project.feedback.push({ id: `feedback-${project.revision}`, decision: "approve-materials", ratings: [], ...input });
            project.phase = "handoff";
            return structuredClone(project);
        },
        generateRound: async (_id, input) => { calls.push(["generate", input]); await new Promise((resolve) => setTimeout(resolve, 25)); },
    };
    const provider = { settings: { model: "test", size: "3840x2160", quality: "max" }, preflight: async () => ({ authenticated: true }) };
    let framework;
    const saveFramework = async (value) => {
        framework = value;
        await mkdir(join(directory, "implementation"), { recursive: true });
        await writeFile(join(directory, "implementation", "run.json"), JSON.stringify(value));
    };
    const controller = createController({
        root, workbench, provider, notify,
        recordApproval: async (input) => {
            calls.push(["approval", input]);
            if (input.expectedRevision !== framework.revision) throw Object.assign(new Error("Stale run revision."), { code: "revision_conflict" });
            assert.equal(input.handsOnConfirmed, true);
            assert.deepEqual(input.handsOnScenarios, ["orbit", "selection"]);
            await saveFramework({ ...framework, revision: framework.revision + 1, status: "DONE" });
        },
    });
    const panel = { projectId: project.projectId };
    const server = await startCanvasServer({ panel, controller, workbench, provider });
    t.after(() => server.close());
    const post = (path, value, headers = {}) => fetch(`${server.url}${path}`, {
        method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(value),
    });
    return { ...server, controller, workbench, calls, panel, post, saveFramework, setProject: (changes) => Object.assign(project, changes) };
}

test("loopback serves only token-scoped assets and registered image IDs", async (t) => {
    const app = await fixture(t);
    assert.equal((await fetch(app.url)).status, 200);
    assert.equal((await fetch(new URL("/", app.url))).status, 404);
    assert.equal((await fetch(`${app.url}.env`)).status, 404);
    assert.equal((await fetch(`${app.url}api/image/known-image`)).headers.get("content-type"), "image/png");
    assert.equal((await fetch(`${app.url}api/image/unknown`)).status, 400);
    assert.equal((await fetch(`${app.url}api/attempt/known-image/known-attempt`)).status, 200);
    assert.equal((await fetch(`${app.url}api/attempt/known-image/foreign-attempt`)).status, 400);
    assert.equal((await fetch(`${app.url}api/attempt/known-image/known-attempt/extra`)).status, 404);
    const response = await fetch(`${app.url}api/state`);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("content-security-policy"), /script-src 'self'/);
    assert.equal((await response.json()).project.projectId, "test-city");
});

test("rejects foreign origins, hosts, non-JSON and oversized requests", async (t) => {
    const app = await fixture(t);
    assert.equal((await app.post("api/preflight", {}, { Origin: "https://example.com" })).status, 403);
    const hostStatus = await new Promise((resolve, reject) => {
        get(app.url, { headers: { Host: "attacker.test" } }, (response) => {
            response.resume();
            resolve(response.statusCode);
        }).on("error", reject);
    });
    assert.equal(hostStatus, 403);
    assert.equal((await fetch(`${app.url}api/preflight`, { method: "POST", body: "{}" })).status, 415);
    assert.equal((await app.post("api/preflight", { data: "x".repeat(1024 * 1024) })).status, 413);
    assert.equal((await app.post("api/preflight", {}, { "sec-fetch-site": "cross-site" })).status, 403);
    assert.equal(app.calls.length, 0);
});

test("human HTTP feedback cannot be labeled by the submitted actor field", async (t) => {
    const app = await fixture(t);
    const response = await app.post("api/feedback", { expectedRevision: 1, roundId: "round-1", decision: "iterate", ratings: [], actor: "ai-test" });
    assert.equal(response.status, 200);
    assert.equal(app.calls[0][1].actor, "human");
    assert.equal((await response.json()).notification.status, "sent");
    assert.equal((await app.post("api/feedback", { expectedRevision: 1 })).status, 409);
});

test("a failed agent delivery is visible without discarding feedback or resending it", async (t) => {
    let attempts = 0;
    const app = await fixture(t, async () => { attempts++; throw new Error("Disconnected"); });
    const response = await app.post("api/feedback", { expectedRevision: 1, roundId: "round-1", decision: "iterate", ratings: [] });
    const result = await response.json();
    assert.equal(result.project.feedback.length, 1);
    assert.equal(result.notification.status, "unknown");
    assert.match(result.notification.error, /Feedback is saved/);
    await app.controller.wakeAgent("test-city", "retry", result.notification.id);
    assert.equal(attempts, 1);
});

test("campaign material approval is browser-only, fixes provenance and rejects cross-site requests", async (t) => {
    const app = await fixture(t);
    const input = { expectedRevision: 1, campaignId: "campaign-1", materialsConfirmed: true,
        reviewedImages: [], actor: "ai-test", source: "cli" };
    assert.equal((await app.post("api/approve-materials", input, { Origin: "https://example.com" })).status, 403);
    assert.equal(app.calls.length, 0);
    const response = await app.post("api/approve-materials", input);
    assert.equal(response.status, 200);
    assert.equal(app.calls[0][1].actor, "human");
    assert.equal(app.calls[0][1].source, "local-browser");
    const result = await response.json();
    assert.equal(result.project.phase, "handoff");
    assert.deepEqual(result.project.feedback.at(-1).ratings, []);
    assert.equal(result.notification.status, "sent");
    assert.equal((await app.post("api/approve-materials", input)).status, 409);
});

test("generation returns a job and rejects duplicate local starts", async (t) => {
    const app = await fixture(t);
    const response = await app.post("api/generate", { roundId: "round-1" });
    assert.equal(response.status, 202);
    assert.equal((await response.json()).status, "started");
    await assert.rejects(() => app.controller.generate("test-city", { roundId: "round-1" }), /already running/);
    await Promise.all([...app.controller.jobs.values()].map((job) => job.promise));
    const state = await app.controller.state("test-city");
    assert.equal(state.activity[0].status, "finished");
    assert.equal(JSON.stringify(state).includes('"promise"'), false);
});

test("opted-in generation settlement wakes the review agent once without generating extra images", async (t) => {
    const deliveries = [];
    const app = await fixture(t, async (event) => { deliveries.push(event); return "review-message"; });
    app.workbench.generateRound = async (_id, input) => {
        app.calls.push(["generate", input]);
        app.setProject({ rounds: [{
            id: "round-1", agentReview: { status: "awaiting-review" },
            variants: Array.from({ length: 5 }, (_, index) => ({
                id: `image-${index}`, status: "succeeded", imagePath: "image.png", attempts: [{ id: `attempt-${index}` }],
            })),
        }] });
        return app.workbench.getState("test-city");
    };
    await app.controller.generate("test-city", { roundId: "round-1" });
    await Promise.all([...app.controller.jobs.values()].map((job) => job.promise));
    const state = await app.controller.state("test-city");
    assert.equal(state.notification.status, "sent");
    assert.equal(state.activity[0].status, "finished");
    assert.match(deliveries[0].prompt, /optional agent review is awaiting-review/);
    assert.match(deliveries[0].prompt, /unknown paid outcome still requires explicit acknowledgment/);
    await app.controller.wakeAgent("test-city", "same settlement", state.notification.id);
    assert.equal(deliveries.length, 1);
    assert.equal(app.calls.length, 1);
    await assert.rejects(app.controller.generate("test-city", { roundId: "round-1" }), /already has all five/);
});

test("review-agent delivery failure is visible without losing generated images or retrying notification", async (t) => {
    let deliveries = 0;
    const app = await fixture(t, async () => { deliveries++; throw new Error("Mock offline reviewer connection."); });
    app.workbench.generateRound = async () => {
        app.setProject({ rounds: [{
            id: "round-1", agentReview: { status: "awaiting-review" },
            variants: Array.from({ length: 5 }, (_, index) => ({
                id: `image-${index}`, status: "succeeded", imagePath: "image.png", attempts: [{ id: `attempt-${index}` }],
            })),
        }] });
        return app.workbench.getState("test-city");
    };
    await app.controller.generate("test-city", { roundId: "round-1" });
    await Promise.all([...app.controller.jobs.values()].map((job) => job.promise));
    const state = await app.controller.state("test-city");
    assert.equal(state.project.rounds[0].variants.length, 5);
    assert.equal(state.notification.status, "unknown");
    assert.match(state.activity[0].notificationError, /could not be confirmed/);
    await app.controller.wakeAgent("test-city", "same event", state.notification.id);
    assert.equal(deliveries, 1);
});

test("new user project cannot enable AI-test mode and framework starts require handoff", async (t) => {
    const app = await fixture(t);
    assert.equal((await app.post("api/start-framework", {})).status, 400);
    const response = await app.post("api/create", { projectId: "another-city", title: "Another", brief: "World", aiTestMode: true });
    assert.equal(response.status, 200);
    assert.equal(app.calls[0][1].aiTestMode, false);
    assert.equal(app.calls[0][1].createOnly, true);
    assert.equal(app.panel.projectId, "test-city");
});

test("framework approval is a guarded human route, binds evidence, and cannot approve an AI pilot", async (t) => {
    const app = await fixture(t);
    const input = {
        expectedRevision: 7, expectedProjectRevision: 2,
        expectedArtifactHash: "a".repeat(64), expectedAcceptanceHash: "b".repeat(64),
        handsOnConfirmed: true, handsOnScenarios: ["orbit", "selection"],
        actor: "ai-test", source: "agent",
    };
    assert.equal((await app.post("api/approve-framework", input)).status, 400);
    app.setProject({ phase: "handoff", aiTestMode: true });
    await app.saveFramework({ status: "AWAITING_HUMAN_APPROVAL", revision: 7 });
    const rejected = await app.post("api/approve-framework", input);
    assert.equal(rejected.status, 400);
    assert.match((await rejected.json()).error, /AI pilot projects cannot/);
    assert.equal(app.calls.length, 0);
    app.setProject({ aiTestMode: false });
    assert.equal((await app.post("api/approve-framework", { ...input, expectedRevision: 1 })).status, 409);
    const response = await app.post("api/approve-framework", input);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).framework.status, "DONE");
    const routed = app.calls.at(-1)[1];
    assert.equal(routed.actor, "human");
    assert.equal(routed.source, "local-browser");
    assert.equal(routed.expectedProjectRevision, 2);
    assert.equal(routed.expectedArtifactHash, input.expectedArtifactHash);
    assert.equal(routed.expectedAcceptanceHash, input.expectedAcceptanceHash);
});
