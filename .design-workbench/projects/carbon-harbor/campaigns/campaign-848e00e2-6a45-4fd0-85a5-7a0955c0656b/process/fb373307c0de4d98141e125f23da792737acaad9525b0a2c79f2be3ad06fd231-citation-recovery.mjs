import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = "D:\\AMA-Capstone";
const scratch = path.dirname(fileURLToPath(import.meta.url));
const runId = "23a33c68-1536-44e2-928e-d771c6d80c70";
const campaignId = "campaign-848e00e2-6a45-4fd0-85a5-7a0955c0656b";
const processDirectory = path.join(root, ".design-workbench", "projects", "carbon-harbor", "campaigns", campaignId, "process");
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const serialize = (value) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

async function immutable(file, bytes) {
    try {
        await writeFile(file, bytes, { flag: "wx" });
    } catch (error) {
        if (error.code !== "EEXIST") throw error;
        assert.equal(digest(await readFile(file)), digest(bytes), `Immutable recovery artifact conflict: ${file}`);
    }
}

export async function normalizeCitationHashes(result, packet, readBytes = readFile) {
    assert.equal(result.review.imageId, packet.image.imageId);
    assert.equal(result.review.attemptId, packet.image.attemptId);
    assert.equal(result.review.imageHash, packet.image.imageHash);
    assert(Array.isArray(result.review.evidence), "Critic evidence must be explicit.");
    const sources = [
        ...packet.evidence,
        ...packet.image.derivatives.map((entry) => ({ ...entry, locator: entry.file, kind: "image" })),
        ...packet.references.map((entry) => ({ ...entry, locator: entry.file, kind: "image" })),
    ];
    const permitted = new Map(sources.map((entry) => [path.resolve(entry.locator), entry]));
    const normalized = structuredClone(result);
    const corrections = [];
    for (const item of normalized.review.evidence) {
        const source = permitted.get(path.resolve(item.locator));
        assert(source, `Evidence outside the explicit blind packet: ${item.locator}`);
        assert.equal(item.id, source.id, "Do not repair an evidence identity.");
        assert.equal(item.kind, source.kind, "Do not reinterpret an evidence kind.");
        assert.match(source.sha256, /^[a-f0-9]{64}$/);
        const actualHash = digest(await readBytes(source.locator));
        assert.equal(actualHash, source.sha256, "Frozen evidence bytes changed.");
        assert.equal(typeof item.sha256, "string", "Missing evidence hashes require explicit recovery.");
        if (/^[a-f0-9]{64}$/.test(item.sha256)) {
            assert.equal(item.sha256, actualHash, "A well-formed conflicting evidence hash is not a transcription repair.");
            continue;
        }
        corrections.push({ id: item.id, kind: item.kind, locator: item.locator,
            originalHash: item.sha256, correctedHash: actualHash });
        item.sha256 = actualHash;
    }
    assert.deepEqual(normalized.review.results, result.review.results);
    assert.equal(normalized.businessAssessment, result.businessAssessment);
    assert.deepEqual(normalized.repairRecommendations, result.repairRecommendations);
    return { normalized, corrections };
}

export async function auditAndRecord(coordinator, job, result, reviewerLabel, workflowRunId) {
    assert.equal(workflowRunId, runId);
    const originalFile = path.join(job.directory, "critic-original-result.json");
    const originalBytes = serialize({ result, reviewerLabel, workflowRunId });
    await immutable(originalFile, originalBytes);
    const packet = JSON.parse(await readFile(job.packetFile, "utf8"));
    const { normalized, corrections } = await normalizeCitationHashes(result, packet);
    if (corrections.length) {
        await immutable(path.join(job.directory, "critic-citation-correction.json"), serialize({
            actor: "coordinator-metadata-repair", workflowRunId, reviewerLabel,
            originalFile, originalSha256: digest(originalBytes),
            packetFile: job.packetFile, packetSha256: digest(await readFile(job.packetFile)),
            normalizedResultSha256: digest(serialize(normalized)), corrections,
            scope: "Malformed citation digests only. IDs, locators, observations, verdicts and repair recommendations are unchanged.",
            inspectionProof: "The unchanged coordinator must still verify all ten actual multimodal tool events and save review-tool-audit.json. No inspection or pass is inferred by this correction.",
        }));
    }
    return coordinator.auditAndRecord(job, normalized, reviewerLabel, workflowRunId);
}

export async function freezeRecoverySources(workflowRunId, workflowSource) {
    assert.equal(workflowRunId, runId);
    const originalFile = path.join(processDirectory, `execution-${runId}.json`);
    const originalBytes = await readFile(originalFile);
    const original = JSON.parse(originalBytes);
    assert.equal(original.workflowRunId, runId);
    assert.equal(original.campaignId, campaignId);
    for (const source of original.sources) {
        assert.equal(digest(await readFile(source.file)), source.sha256);
        if (source.name === "workflow.mjs") continue;
        const currentFile = ["carbon-harbor-campaign.mjs", "carbon-harbor-campaign-images.py"].includes(source.name)
            ? path.join(scratch, source.name) : path.join(root, ".github", "extensions", "design-workbench", source.name);
        assert.equal(digest(await readFile(currentFile)), source.sha256, `Frozen execution source changed: ${source.name}`);
    }
    const sources = [];
    for (const entry of [
        { name: "citation-recovery.mjs", bytes: await readFile(fileURLToPath(import.meta.url)) },
        { name: "workflow-citation-recovery.mjs", bytes: Buffer.from(workflowSource) },
    ]) {
        const sha256 = digest(entry.bytes);
        const file = path.join(processDirectory, `${sha256}-${entry.name}`);
        await immutable(file, entry.bytes);
        sources.push({ name: entry.name, file, sha256 });
    }
    const file = path.join(processDirectory, `execution-amendment-citation-recovery-v1-${runId}.json`);
    const manifest = {
        workflowRunId, campaignId, originalManifest: { file: originalFile, sha256: digest(originalBytes) }, sources,
        reason: "Recover the failed Story critic's malformed citation digest without repeating cached reviews. Skip the already completed initial reassessment on resume.",
        invariants: "Original sources, criteria, policy hashes, budgets, counters, report judgments and paid requests remain unchanged. Actual inspection audit stays mandatory. Same run ID, journal and cumulative accounting.",
    };
    await immutable(file, serialize(manifest));
    return { file, sha256: digest(serialize(manifest)), sources };
}
