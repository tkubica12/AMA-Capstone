import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAgentReport } from '../../../../../.github/extensions/design-workbench/agent-review.mjs';

const out = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(out, '..', '..');
const read = (name) => JSON.parse(fs.readFileSync(path.join(out, name), 'utf8'));
const digest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const packetPath = path.join(root, 'evaluations', 'blind-packets', 'materials-01-a5-blind.json');
const canonPath = path.join(root, 'evaluations', 'blind-packets', 'materials-01-a5-canon-blind.json');
const packet = JSON.parse(fs.readFileSync(packetPath, 'utf8'));
const frozen = read('frozen-criteria.json');
const inventory = read('inspected-evidence.json');
const reports = ['review.raw.json', 'review.json'];
const counts = { pass: 0, fail: 0, blocked: 0 };
const policy = { criteria: packet.criteria, evidence: packet.evidence };

assert.deepEqual(frozen.criteria, packet.criteria);
assert.deepEqual(frozen.evidence, packet.evidence);
assert.equal(frozen.policyHash, packet.policyHash);
assert.equal(packet.revision, 230);
assert.equal(packet.roundId, 'round-6cb83566-c5ec-495c-9b1c-baeb5a9303d2');
assert.equal(digest(canonPath), 'de5f40b5f814b885eb765081ac63380fe33a11bf78b6edcd89c2fca7b6aa8aab');
assert.equal(digest(packetPath), frozen.sourcePacketSha256);
assert.equal(packet.images.length, 3);
assert.equal(packet.criteria.length, 8);
assert.deepEqual(fs.readFileSync(path.join(out, reports[0])), fs.readFileSync(path.join(out, reports[1])));
const byFile = new Map(inventory.artifacts.map((a) => [a.file, a]));
assert.equal(byFile.size, inventory.artifacts.length);
for (const artifact of inventory.artifacts) {
    assert.equal(digest(path.resolve(root, artifact.file)), artifact.sha256, artifact.file);
}
const perReport = [];
for (const reportName of reports) {
    const report = read(reportName);
    assert.deepEqual(Object.keys(report).sort(), ['expectedRevision', 'reviews', 'roundId']);
    assert.equal(report.expectedRevision, packet.revision);
    assert.equal(report.roundId, packet.roundId);
    assert.equal(report.reviews.length, 3);
    const rows = [];
    for (const [index, review] of report.reviews.entries()) {
        const bound = packet.images[index];
        const normalized = validateAgentReport(review, policy);
        assert.deepEqual(normalized, review);
        assert.equal(review.imageId, bound.imageId);
        assert.equal(review.attemptId, bound.attemptId);
        assert.equal(review.imageHash, bound.imageHash);
        assert.equal(digest(bound.file), bound.imageHash);
        assert.equal(review.checker, 'materials-blind-a5');
        assert.equal(review.results.length, 8);
        assert.deepEqual(review.results.map((r) => r.checkId), packet.criteria.map((c) => c.id));
        assert.ok(!review.evidence.some((e) => e.id === 'generated-image'));
        const declared = new Set(['generated-image', ...review.evidence.map((e) => e.id)]);
        for (const result of review.results) {
            assert.ok(result.evidenceIds.every((id) => declared.has(id)));
        }
        for (const evidence of review.evidence) {
            assert.ok(byFile.has(evidence.locator), evidence.locator);
            assert.equal(evidence.sha256, byFile.get(evidence.locator).sha256);
        }
        const canon = review.evidence.find((e) => e.id === 'blind-canonical-specification-177');
        assert.equal(canon.locator, 'evaluations\\blind-packets\\materials-01-a5-canon-blind.json');
        assert.equal(canon.sha256, frozen.canonicalSpecificationSha256);
        const viewCounts = { pass: 0, fail: 0, blocked: 0 };
        for (const result of review.results) {
            viewCounts[result.status]++;
            if (reportName === reports[0]) counts[result.status]++;
        }
        rows.push({
            imageId: review.imageId, attemptId: review.attemptId, imageHash: review.imageHash,
            schemaValid: true, ownEvidenceNamespaceValid: true, evidenceHashesValid: true,
            boundImageValid: true, criteriaCount: 8, counts: viewCounts,
        });
    }
    perReport.push({ file: reportName, sha256: digest(path.join(out, reportName)), valid: true, reviews: rows });
}
assert.equal(counts.pass + counts.fail + counts.blocked, 24);
const originals = inventory.artifacts.filter((a) => a.role.endsWith('original'));
const derivatives = inventory.artifacts.filter((a) => ['native-size-jpeg-overview', 'lossless-native-pixel-quadrant'].includes(a.role));
assert.equal(originals.length, 4);
assert.ok(originals.every((a) => a.width === 3840 && a.height === 2160));
assert.equal(derivatives.length, 20);
assert.equal(derivatives.filter((a) => a.lossless).length, 16);
assert.equal(inventory.successfulImageCalls.length, 20);
assert.equal(inventory.unsuccessfulImageCalls.length, 0);
assert.equal(new Set(inventory.successfulImageCalls.map((c) => c.file)).size, 20);
assert.deepEqual(new Set(inventory.successfulImageCalls.map((c) => c.file)), new Set(derivatives.map((a) => a.file)));
assert.ok(inventory.successfulImageCalls.every((c) => c.tool === 'functions.view' && c.status === 'success'));
const validation = {
    expectedRevision: packet.revision,
    roundId: packet.roundId,
    checker: 'materials-blind-a5',
    policyHash: packet.policyHash,
    frozenCriteriaExact: true,
    policyIdentityQualification: 'Identity/criteria copied unchanged from packet; validateAgentReport uses exact criteria/evidence. No unprovided budget fields inferred or complete policyHash recomputation claimed.',
    canonicalHashVerified: true,
    counts24: true,
    judgmentCount: 24,
    totals: counts,
    perReport,
    hashesAndDimensions: originals,
    allInventoriedHashesVerified: true,
    allReportEvidenceInventoriedAndHashBound: true,
    reportsByteIdentical: true,
    normalizationPerformed: false,
    imageCallSummary: { recordedSuccessful: 20, recordedFailed: 0, originalDirectViews: 0, jpegOverviews: 4, nativeLosslessQuadrants: 16 },
    toolProvenanceQualification: 'Call records are the reviewer-authored record of observed actual view results, not independently validated by this script; parent must audit real multimodal tool-event payloads.',
    pixelDimensionQualification: 'Native dimensions and crop pixel equality measured by installed Pillow during prepare_evidence.py, not inferred from image manifests.',
    inspectedEvidenceSha256: digest(path.join(out, 'inspected-evidence.json')),
    schemaSource: {
        file: '..\\..\\..\\.github\\extensions\\design-workbench\\agent-review.mjs',
        sha256: digest(path.resolve(root, '..', '..', '..', '.github', 'extensions', 'design-workbench', 'agent-review.mjs')),
        role: 'expressly-permitted-local-validator-schema',
    },
};
fs.writeFileSync(path.join(out, 'validation.json'), JSON.stringify(validation, null, 2) + '\n');
console.log(JSON.stringify({ judgmentCount: 24, totals: counts, reportsByteIdentical: true, schemaValid: true, imageCalls: validation.imageCallSummary }));
