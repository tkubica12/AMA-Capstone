import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createAgentReview, validateAgentReport } from '../../../../../.github/extensions/design-workbench/agent-review.mjs';

const output = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(output, '..', '..');
const digest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const packetFile = path.join(project, 'evaluations', 'blind-packets', 'materials-01-a4-blind.json');
const canonFile = path.join(project, 'evaluations', 'blind-packets', 'materials-01-a4-canon-blind.json');
const packet = read(packetFile);
const policy = createAgentReview({
    criteria: packet.criteria, evidence: packet.evidence,
    maxAttemptsPerVariant: 5, noProgressLimit: 3,
});
assert.equal(policy.policyHash, packet.policyHash);
assert.equal(digest(canonFile), 'de5f40b5f814b885eb765081ac63380fe33a11bf78b6edcd89c2fca7b6aa8aab');
const reportFile = path.join(output, 'review.json');
const rawFile = path.join(output, 'review.raw.json');
assert.ok(fs.readFileSync(reportFile).equals(fs.readFileSync(rawFile)));
const report = read(reportFile);
assert.deepEqual(Object.keys(report).sort(), ['expectedRevision', 'reviews', 'roundId']);
assert.equal(report.expectedRevision, 222);
assert.equal(report.roundId, packet.roundId);
assert.equal(report.reviews.length, 4);
const inspected = read(path.join(output, 'inspected-evidence.json'));
const frozen = read(path.join(output, 'frozen-criteria.json'));
const pillowReadback = read(path.join(output, 'pillow-readback.json'));
assert.equal(pillowReadback.imageArtifactCount, 30);
assert.equal(pillowReadback.exactPixelComparisonCount, 20);
assert.deepEqual(frozen.criteria, packet.criteria);
assert.deepEqual(frozen.evidence, packet.evidence);
assert.equal(frozen.policyHash, policy.policyHash);
const inventory = new Map(inspected.artifacts.map((item) => [item.file, item]));
for (const artifact of inspected.artifacts) {
    assert.equal(digest(path.join(project, artifact.file)), artifact.sha256);
}
assert.equal(inspected.successfulImageCalls.length, 25);
for (const call of inspected.successfulImageCalls) {
    assert.equal(call.tool, 'functions.view');
    assert.equal(call.status, 'success');
    assert.ok(inventory.has(call.file));
}
const totals = { pass: 0, fail: 0, blocked: 0 };
const perView = [];
for (const [index, review] of report.reviews.entries()) {
    const bound = packet.images[index];
    assert.equal(review.imageId, bound.imageId);
    assert.equal(review.attemptId, bound.attemptId);
    assert.equal(review.imageHash, digest(bound.file));
    assert.equal(review.imageHash, bound.imageHash);
    assert.equal(review.checker, 'materials-blind-a4');
    validateAgentReport(review, policy);
    const ownEvidence = new Map(review.evidence.map((item) => [item.id, item]));
    assert.ok(!ownEvidence.has('generated-image'));
    assert.equal(ownEvidence.get('blind-canonical-specification-177').sha256, digest(canonFile));
    for (const item of review.evidence) {
        assert.ok(inventory.has(item.locator), item.locator);
        assert.equal(item.sha256, inventory.get(item.locator).sha256);
    }
    const counts = { pass: 0, fail: 0, blocked: 0 };
    for (const result of review.results) {
        counts[result.status]++;
        totals[result.status]++;
        for (const id of result.evidenceIds) {
            assert.ok(id === 'generated-image' || ownEvidence.has(id));
        }
    }
    perView.push({
        title: bound.title, imageId: review.imageId, attemptId: review.attemptId,
        imageHash: review.imageHash, schemaCheck: 'passed', counts,
    });
}
assert.equal(totals.pass + totals.fail + totals.blocked, 32);
const originals = inspected.artifacts.filter((item) => item.role?.endsWith('original'));
assert.equal(originals.length, 5);
assert.ok(originals.every((item) => item.width === 3840 && item.height === 2160));
const quadrants = inspected.artifacts.filter((item) => item.role === 'lossless-native-quadrant');
assert.equal(quadrants.length, 20);
assert.ok(quadrants.every((item) => item.width === 1920 && item.height === 1080 && item.pixelEqualityVerified));
const overview = inspected.artifacts.filter((item) => item.role === 'native-jpeg-overview');
assert.equal(overview.length, 5);
assert.ok(overview.every((item) => item.width === 3840 && item.height === 2160 && item.quality === 97 && !item.resized));
const validation = {
    expectedRevision: 222, roundId: packet.roundId, checker: 'materials-blind-a4',
    policyHash: policy.policyHash, frozenCriteriaUnchanged: true,
    blindPacketHash: digest(packetFile), blindCanonicalHash: digest(canonFile),
    reportHash: digest(reportFile), rawReportHash: digest(rawFile), identicalReportBytes: true,
    schemaValidator: {
        file: '.github\\extensions\\design-workbench\\agent-review.mjs',
        sha256: digest(path.resolve(output, '..', '..', '..', '..', '..', '.github', 'extensions', 'design-workbench', 'agent-review.mjs')),
        function: 'validateAgentReport', results: 'passed for all four reviews',
        guardedRecordingOperationCalled: false,
    },
    judgmentCount: 32, totals, perView, originals, quadrantCount: 20, overviewCount: 5,
    hashesRechecked: inspected.artifacts.length,
    imageCallRecordCount: 25, unsuccessfulImageCallRecordCount: 0,
    toolProvenanceCheck: 'not established by script; parent must audit actual successful functions.view event payloads',
    dimensionsAndPixelsCheck: 'installed Pillow preparation verified original dimensions and lossless crop byte equality; independent manifest assertions checked here',
    independentPillowReadback: pillowReadback,
    candidateFilesUnchanged: true, fifthViewReviewed: false, approvalGranted: false,
};
fs.writeFileSync(path.join(output, 'validation.json'), JSON.stringify(validation, null, 2) + '\n');
console.log(JSON.stringify({ judgmentCount: 32, totals, perView, reportHash: validation.reportHash }, null, 2));
