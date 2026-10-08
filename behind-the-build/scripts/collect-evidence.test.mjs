import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const id = "design-study-2026-10-04-r595";
const directory = join(root, "behind-the-build", "artifacts", "snapshots", id);
const snapshot = JSON.parse(await readFile(join(directory, "assets.json"), "utf8"));
const asset = (alias) => {
    const result = snapshot.assets.find((entry) => entry.alias === alias);
    assert(result, `Unknown editorial alias: ${alias}`);
    return result;
};

test("historical baseline and counts are explicit", () => {
    assert.equal(snapshot.project.revision, 595);
    assert.equal(snapshot.project.phase, "materials");
    assert.equal(snapshot.project.approvedMaterialIds.length, 0);
    assert.equal(snapshot.counts.attempts, 202);
    assert.deepEqual(snapshot.counts.attemptStatuses, { succeeded: 190, unknown: 12 });
    assert.equal(snapshot.counts.imageBoundReviewRecords, 180);
    assert.equal(snapshot.counts.humanSubmissions, 5);
    assert.equal(snapshot.counts.humanRatings, 25);
    assert.equal(snapshot.counts.materialScenarios, 20);
    assert.equal(snapshot.assets.length, 43);
});

test("human approval binds the displayed image, not a later repair", () => {
    const approved = asset("approved-direction");
    assert.equal(approved.humanFeedback[0].score, 10);
    assert.equal(approved.humanFeedback[0].attemptExplicitlyBound, true);
    assert.equal(approved.reviews[0].passed, 7);
    assert.equal(asset("sines-last").humanFeedback.length, 0);
    assert.equal(asset("regression-last").humanFeedback.length, 0);
});

test("regression and reassessment preserve distinct review scopes", () => {
    assert.equal(asset("regression-best").reviews[0].passed, 5);
    assert.equal(asset("regression-last").reviews[0].passed, 3);
    const before = asset("finance-before").reviews;
    assert.deepEqual(before.map((review) => review.passed), [8, 7]);
    assert.equal(before[0].scopeId, null);
    assert.equal(before[1].scopeId, asset("finance-after").reviews[0].scopeId);
    assert.equal(asset("finance-after").reviews[0].passed, 8);
    assert.equal(asset("stakes-before").reviews[0].scopeId, null);
    assert.notEqual(asset("stakes-focused").reviews[0].scopeId, null);
});

test("early planned prompts are not misrepresented as retained request prompts", () => {
    assert.match(asset("origin-selected").promptProvenance, /per-request prompt was not retained/);
    assert.equal(asset("finance-after").promptProvenance, "exact-per-attempt-prompt");
});

test("visual progress sequences resolve to evidence and cover twenty distinct use cases", async () => {
    const plan = JSON.parse(await readFile(join(root, "behind-the-build", "story",
        "design-progress-sequences.json"), "utf8"));
    assert.equal(plan.assetSnapshotId, snapshot.snapshotId);
    assert.equal(plan.status, "editorial-plan-not-rendered");
    for (const sequence of plan.sequences) {
        assert(sequence.steps.length >= 2);
        for (const step of sequence.steps) {
            asset(step.asset);
            assert(step.caption.length > 0);
        }
    }
    const milestones = plan.sequences.find((sequence) => sequence.id === "primary-interface-milestones");
    assert.deepEqual(milestones.steps.map((step) => asset(step.asset).roundNumber), [1, 2, 3, 4, 5]);
    const coverage = plan.sequences.find((sequence) => sequence.id === "one-direction-many-jobs");
    const numbers = coverage.groups.flatMap((group) => group.materialNumbers).sort((a, b) => a - b);
    assert.deepEqual(numbers, Array.from({ length: 20 }, (_, index) => index + 1));
    assert.equal(plan.implementationSequence.baselineStatus, "pre-cycle-unvalidated");
    assert.deepEqual(plan.implementationSequence.futureCycleAssets, []);
});

test("every editorial derivative matches its recorded source and JPEG hash", async () => {
    const provenance = JSON.parse(await readFile(join(directory, "previews", "provenance.json"), "utf8"));
    assert.equal(provenance.previews.length, 43);
    for (const preview of provenance.previews) {
        assert.equal(preview.sourceSha256, asset(preview.alias).source.sha256);
        const bytes = await readFile(join(directory, "previews", preview.file));
        assert.equal(createHash("sha256").update(bytes).digest("hex"), preview.sha256);
        assert.equal(bytes.readUInt16BE(0), 0xffd8);
    }
});

test("collector verifies historical sources and refuses overwrite or invalid identifiers", () => {
    const script = join(root, "behind-the-build", "scripts", "collect-evidence.mjs");
    const verified = JSON.parse(execFileSync(process.execPath, [script, "verify", id],
        { cwd: root, encoding: "utf8" }));
    assert.equal(verified.verifiedAssets, 43);
    assert.equal(verified.verifiedSourceFiles, 138);
    const overwrite = spawnSync(process.execPath, [script, "snapshot", id, "e5df625"],
        { cwd: root, encoding: "utf8" });
    assert.notEqual(overwrite.status, 0);
    assert.match(overwrite.stderr, /Snapshot already exists/);
    const invalid = spawnSync(process.execPath, [script, "verify", "..\\outside"],
        { cwd: root, encoding: "utf8" });
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /Invalid snapshot ID/);
});
