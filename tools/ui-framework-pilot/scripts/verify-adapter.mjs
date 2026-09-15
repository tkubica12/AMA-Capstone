import * as fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fixtureRoot } from './build.mjs';
import { projectPath, safePath, getStatus } from '../../../.agents/skills/ui-framework-loop/scripts/run.mjs';
import { scenarioCapturePlan } from '../../../.agents/skills/ui-framework-loop/scripts/capture-plan.mjs';

const args = process.argv.slice(2);
const previousReportPath = path.join(fixtureRoot, 'output', 'playwright-results.json');
const previousReport = fs.existsSync(previousReportPath) ? fs.readFileSync(previousReportPath) : null;
if (args.length && (args.length !== 2 || args[0] !== '--source-project')) throw new Error('Use [--source-project approved-project-id]');
let source = null;
if (args.length) {
  const directory = projectPath(path.resolve(fixtureRoot, '..', '..'), args[1]);
  const project = JSON.parse(fs.readFileSync(safePath(directory, 'project.json'), 'utf8'));
  assert.equal(project.phase, 'handoff', 'Validate an approved canonical handoff snapshot, not mutable material drafts');
  const files = ['scene/scene.json', 'scene/scenarios.json'].map(relative => ({
    path: relative, content: fs.readFileSync(safePath(directory, relative), 'utf8'),
  }));
  assert.deepEqual(JSON.parse(files[0].content), project.specification.scene, 'Canonical scene must match current approved specification');
  assert.deepEqual(JSON.parse(files[1].content), project.specification.scenarios, 'Canonical scenario array must match current approved specification');
  source = { directory, projectId: project.projectId, projectRevision: project.revision, specificationRevision: project.specificationRevision, files };
}

// Isolated integration test data, not a real visual handoff or a claim of approved design.
const workspaceRoot = path.join(fixtureRoot, 'output', 'adapter-verification', randomUUID());
const options = { workspaceRoot, projectId: 'adapter-test' };
const root = projectPath(workspaceRoot, options.projectId);
const write = (relative, value) => {
  const destination = path.join(root, relative);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, typeof value === 'string' ? value : JSON.stringify(value, null, 2));
};
const logo = fs.readFileSync(path.join(fixtureRoot, 'assets', 'mark.svg'), 'utf8');
const imageHash = createHash('sha256').update(logo).digest('hex');
const lowAnchor = '<!-- Synthetic adapter calibration anchor, not a real judged example. -->\n' + logo;
const lowImageHash = createHash('sha256').update(lowAnchor).digest('hex');
const contract = JSON.parse(fs.readFileSync(path.resolve(fixtureRoot, '..', '..', '.agents', 'skills', 'ui-framework-loop', 'references', 'acceptance.example.json'), 'utf8'));
contract.approval = { actor: 'ai-test', approvedAt: new Date().toISOString() };
contract.visual.calibration = { status: 'approved', actor: 'ai-test', examples: [
  { id: 'synthetic-low', imageHash: lowImageHash, imagePath: 'test-inputs/calibration-low.svg', score: 50, reason: 'Synthetic schema anchor for adapter testing only; not visual calibration.' },
  { id: 'synthetic-high', imageHash, score: 90, reason: 'Synthetic schema anchor for adapter testing only; not visual calibration.' },
] };
write('project.json', {
  schemaVersion: 1, projectId: options.projectId, title: 'Isolated adapter integration test — no visual acceptance', brief: 'Verify evidence plumbing, not artwork similarity.', aiTestMode: true, revision: 1, phase: 'handoff',
  approvedDirectionIds: ['test-direction'], approvedMaterialIds: ['test-material'],
  rounds: [{ id: 'synthetic-test-inputs', kind: 'materials', variants: [
    { id: 'test-direction', imagePath: 'test-inputs/direction.svg' },
    { id: 'test-material', imagePath: 'test-inputs/material.svg' },
  ] }],
  specification: { styleGuide: 'Synthetic adapter test only', scene: 'Original fixture', scenarios: 'Actual pointer tests', acceptance: 'No visual judge/human approval in this test' },
});
write('test-inputs/direction.svg', logo);
write('test-inputs/material.svg', logo);
write('test-inputs/calibration-low.svg', lowAnchor);
write('approved/style-guide.md', 'SYNTHETIC ADAPTER TEST. These inputs exercise identity/evidence plumbing. They are not a calibrated real design and no visual acceptance is claimed.');
write('approved/acceptance.json', contract);
write('scene/scene.json', source?.files[0].content ?? fs.readFileSync(path.join(fixtureRoot, 'data', 'scene.json'), 'utf8'));
const canonicalViews = source ? JSON.parse(source.files[1].content) : [{ id: 'canonical-overview', camera: contract.captures.frames[0].camera, time: 0, purpose: 'Synthetic immutable canonical view' }];
assert(Array.isArray(canonicalViews) && canonicalViews.length, 'Canonical scenarios stay a nonempty array');
const sourceProvenance = source ? {
  projectId: source.projectId, projectRevision: source.projectRevision, specificationRevision: source.specificationRevision,
  files: source.files.map(file => ({ path: file.path, sha256: createHash('sha256').update(file.content).digest('hex') })),
  scope: 'Read-only copies of approved scene/scenarios. Acceptance/calibration remain synthetic adapter test inputs, not a live evaluation.',
} : null;
if (sourceProvenance) write('test-inputs/source-provenance.json', sourceProvenance);
const testEntries = JSON.parse(fs.readFileSync(path.join(fixtureRoot, 'data', 'scenarios.json'), 'utf8'));
const executableScenarios = [...canonicalViews, ...testEntries.filter(entry => !canonicalViews.some(existing => existing.id === entry.id))];
write('scene/scenarios.json', executableScenarios);
const originalFiles = ['project.json', 'approved/acceptance.json', 'approved/style-guide.md', 'scene/scene.json', 'scene/scenarios.json'];
const originals = originalFiles.map(relative => fs.readFileSync(path.join(root, relative), 'utf8'));
const result = spawnSync(process.execPath, [path.join(fixtureRoot, 'scripts', 'pilot.mjs'), '--project', options.projectId, '--workspace', workspaceRoot], { cwd: fixtureRoot, stdio: 'inherit', shell: false });
assert.equal(result.status, 0, 'Fixed build/browser/record adapter succeeds');
const run = getStatus(options);
assert.equal(run.status, 'RUNNING');
assert.equal(run.checks.visual, 'NOT_RUN');
assert.equal(run.humanApproval, null);
assert.equal(run.acceptanceSource, 'approved/acceptance.json');
assert.equal(fs.existsSync(path.join(root, 'implementation', 'framework-acceptance.json')), false, 'Direct path requires no derived proposal or approval');
assert.deepEqual(originalFiles.map(relative => fs.readFileSync(path.join(root, relative), 'utf8')), originals, 'Runner never modifies canonical/backend files');
const cycle = run.cycles.at(-1);
assert(cycle.evidence.captures && cycle.evidence.functional && cycle.judgePacket);
const functional = JSON.parse(fs.readFileSync(path.join(root, cycle.evidence.functional.path), 'utf8'));
assert(functional.attachments.some(file => file.path.endsWith('.webm')));
assert(functional.report.checks.every(check => check.status === 'PASS'));
assert(functional.report.verifierFiles.length >= 4);
assert.equal(functional.binding.artifactHash, cycle.artifactHash);
const packet = JSON.parse(fs.readFileSync(path.join(root, cycle.judgePacket.path), 'utf8'));
const baselineAttachment = packet.functional.attachments.find(item => item.source.endsWith('/observations.json'));
const baseline = JSON.parse(fs.readFileSync(path.join(root, baselineAttachment.path), 'utf8'));
assert(baseline.lifecycle.some(item => item.phase === 'interaction-video-complete'));
assert(baseline.lifecycle.some(item => item.phase === 'still-captures-complete'));
for (const context of baseline.lifecycle) for (const page of context.pages) {
  assert(page.released.disposed && !page.released.animationScheduled && page.released.contextLost);
  assert.equal(page.idle.animationCallbacks, page.stopped.animationCallbacks);
  assert.equal(page.released.rendererBookkeeping.geometries, 0);
}
if (previousReport) assert.deepEqual(fs.readFileSync(previousReportPath), previousReport, 'Isolated verification preserves the previous failed Playwright report');
assert.equal(packet.captures.report.frames.length, contract.captures.frames.length);
const scenarioPlan = scenarioCapturePlan(executableScenarios, contract.captures);
assert.deepEqual(packet.captures.report.scenarioFrames.map(({ file, ...frame }) => frame), scenarioPlan);
assert.equal(packet.captures.attachments.length, contract.captures.frames.length + scenarioPlan.length);
for (const [index, frame] of scenarioPlan.entries()) {
  const image = fs.readFileSync(path.join(root, packet.captures.attachments[contract.captures.frames.length + index].path));
  assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [frame.captureViewport.width, frame.captureViewport.height]);
}
assert.deepEqual(packet.canonicalScenarios, executableScenarios);
assert.equal(packet.calibrationImages.length, 2);
const supplementAttachment = packet.functional.attachments.find(item => item.source.endsWith('/default-graphics.json'));
assert(supplementAttachment, 'Supplementary default-graphics raw report is copied into the blind packet');
const supplementBytes = fs.readFileSync(path.join(root, supplementAttachment.path));
assert.equal(createHash('sha256').update(supplementBytes).digest('hex'), supplementAttachment.sha256);
const supplement = JSON.parse(supplementBytes);
assert.deepEqual(supplement.binding, cycle.binding);
assert.equal(supplement.artifactBefore.artifactHash, cycle.artifactHash);
assert.deepEqual(supplement.artifactBefore, supplement.artifactAfter);
assert.deepEqual(supplement.launch.additionalArgs, []);
assert(!supplement.launch.effectiveLaunchArguments.some(arg => /^--(?:use-angle|use-gl|ignore-gpu-blocklist|disable-gpu)(?:=|$)/.test(arg)));
assert(supplement.launch.effectiveLaunchArguments.length > 0 && supplement.browser.product);
for (const phase of [supplement.noVideo, supplement.recorded]) {
  assert(['HARDWARE_REPORTED', 'SOFTWARE_FALLBACK', 'UNKNOWN'].includes(phase.backend.classification));
  assert.deepEqual(phase.gl.drawingBuffer, [1920, 1080]); assert.equal(phase.gl.dpr, 1);
  assert(phase.measurement.summary.renderedFrames > 0 && phase.measurement.summary.raf.count > 0);
  assert(phase.measurement.summary.markers.some(marker => marker.screenDisplacement > 0));
  assert.equal(phase.measurement.summary.labelLayoutDelta, 0, 'Stationary animation must not redo world-label layout');
  assert.equal(phase.measurement.summary.boundsProjectionDelta, 0, 'Stationary animation must not project static bounds');
}
assert(supplement.recorded.interactions.some(item => item.type === 'pointer-pick' && item.hit.detail.triangle !== null));
for (const media of supplement.media) {
  const copied = packet.functional.attachments.find(item => item.source === media.file);
  assert(copied, 'Every supplementary PNG/video must be in the immutable packet, not just the incoming directory');
  assert.equal(copied.sha256, media.sha256);
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(root, copied.path))).digest('hex'), copied.sha256);
}
assert(supplement.media.some(item => item.role === 'default-graphics-interaction-video'));
assert.equal(supplement.media.filter(item => item.file.endsWith('.png')).length, 2);
assert.equal(supplement.lifecycle.length, 2);
for (const context of supplement.lifecycle) for (const page of context.pages) assert(page.released.contextLost && !page.released.animationScheduled);
assert(packet.functional.attachments.some(item => item.source.endsWith('/observations.json')), 'Original SwiftShader observations remain visible');
assert(packet.functional.attachments.some(item => item.source.endsWith('/interaction.webm')), 'Original SwiftShader video remains visible');
if (source) for (const file of source.files) assert.equal(fs.readFileSync(safePath(source.directory, file.path), 'utf8'), file.content, 'Source canonical snapshot remains untouched');
console.log(JSON.stringify({ result: 'PASS', status: run.status, visualJudge: 'NOT_RUN', humanApproval: 'NOT_RUN', projectPath: root, sourceProvenance, lifecycle: [...baseline.lifecycle, ...supplement.lifecycle].map(({ phase, closeDurationMs }) => ({ phase, closeDurationMs })), defaultGraphics: { backend: supplement.noVideo.backend, renderer: supplement.noVideo.gl.unmaskedRenderer, noVideo: supplement.noVideo.measurement.summary, recorded: supplement.recorded.measurement.summary }, note: 'Actual Edge captures, live-input video and bound evidence recorded. Synthetic test references only. No design acceptance claimed.' }, null, 2));
