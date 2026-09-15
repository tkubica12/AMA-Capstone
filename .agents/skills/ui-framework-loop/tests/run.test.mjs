import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { LIMITS, startRun, getStatus, beginCycle, recordEvidence, evaluateCycle, recordHumanApproval, cancelRun, projectPath, validateContract, proposeRunnerContract, approveRunnerContract, hashJSON } from '../scripts/run.mjs';
import { scenarioCapturePlan } from '../scripts/capture-plan.mjs';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const example = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', 'acceptance.example.json'), 'utf8'));
function fixture(t, { aiTestMode = false, limits, testFixture = aiTestMode } = {}) {
  const workspaceRoot = path.join(repository, 'tools', 'ui-framework-pilot', 'output', 'unit-tests', randomUUID());
  const options = { workspaceRoot, projectId: 'test-city', testFixture };
  const root = projectPath(workspaceRoot, options.projectId);
  const write = (relative, content) => {
    const filename = path.join(root, relative); fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content));
  };
  const contract = structuredClone(example);
  contract.approval = { actor: aiTestMode ? 'ai-test' : 'human', approvedAt: new Date().toISOString() };
  contract.visual.calibration = { status: 'approved', actor: contract.approval.actor, examples: [{ id: 'low', score: 55, imageHash: 'a'.repeat(64), reason: 'Insufficient contrast' }, { id: 'good', score: 90, imageHash: 'b'.repeat(64), reason: 'Approved coherent finish' }] };
  if (limits) contract.limits = { ...contract.limits, ...limits };
  write('project.json', { schemaVersion: 1, projectId: options.projectId, title: 'Synthetic harness test', revision: 7, phase: 'handoff', aiTestMode, approvedDirectionIds: ['direction'], approvedMaterialIds: ['material'], rounds: [{ variants: [{ id: 'direction', imagePath: 'images/direction.png' }, { id: 'material', imagePath: 'images/material.png' }] }], specification: { styleGuide: 'test', scene: 'test', scenarios: 'test', acceptance: 'test' } });
  // Unit tests exercise binding/dimension validation, not image quality. Browser tests supply real rendered PNGs.
  const png = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);
  png.writeUInt32BE(1920, 16); png.writeUInt32BE(1080, 20);
  write('images/direction.png', png); write('images/material.png', png);
  for (const [index, anchor] of contract.visual.calibration.examples.entries()) {
    const bytes = Buffer.from(png); bytes[32] = index + 1;
    anchor.imagePath = `implementation/calibration/${anchor.id}.png`;
    anchor.imageHash = createHash('sha256').update(bytes).digest('hex');
    write(anchor.imagePath, bytes);
  }
  write('approved/style-guide.md', 'Approved test intent, geometry and palette.');
  write('approved/acceptance.json', contract);
  write('scene/scene.json', { seed: 731 }); write('scene/scenarios.json', { heldOut: [] });
  write('implementation/artifact/index.html', '<canvas>Original geometry</canvas>');
  t.after(() => fs.rmSync(workspaceRoot, { recursive: true, force: true }));
  function evidence({ score = 90, failed = [], missing = [], simulated = false, designChangeRequested = false } = {}) {
    const run = getStatus(options), cycle = run.cycles.at(-1), binding = cycle.binding;
    const frames = contract.captures.frames.map(frame => {
      const file = `implementation/incoming/${cycle.number}/${frame.id}.png`; write(file, png); return { ...frame, file };
    });
    write(`implementation/incoming/${cycle.number}/proof.json`, { unitOnly: true, cycle: cycle.number });
    const functional = { binding, checks: contract.checks.filter(check => !missing.includes(check.id)).map(check => ({ id: check.id, status: failed.includes(check.id) ? 'FAIL' : 'PASS', measured: check.value })), heldOutScenarioIds: contract.captures.heldOutScenarioIds, evidenceFiles: [`implementation/incoming/${cycle.number}/proof.json`] };
    const scenarioFrames = scenarioCapturePlan(JSON.parse(fs.readFileSync(path.join(root, 'scene', 'scenarios.json'))), contract.captures).map(frame => {
      const file = `implementation/incoming/${cycle.number}/canonical-${frame.id}.png`, bytes = Buffer.from(png);
      bytes.writeUInt32BE(frame.captureViewport.width, 16); bytes.writeUInt32BE(frame.captureViewport.height, 20);
      write(file, bytes); return { ...frame, file };
    });
    const captures = { binding, seed: contract.captures.seed, viewport: { width: 1920, height: 1080 }, frames, scenarioFrames };
    recordEvidence({ ...options, type: 'captures', report: captures });
    const withPacket = recordEvidence({ ...options, type: 'functional', report: functional });
    const judge = { binding, packetHash: withPacket.cycles.at(-1).judgePacket.sha256, independentContext: true, contextPolicy: 'references-intent-rubric-captures-tests-only', model: 'unit-test-judge', simulated, verdict: 'PASS', dimensions: Object.fromEntries(contract.visual.dimensions.map(d => [d.id, score])), invariants: contract.visual.invariants.map(i => ({ id: i.id, pass: true, evidence: 'unit-test capture' })), motionLimitationAcknowledged: true, designChangeRequested };
    recordEvidence({ ...options, type: 'judge', report: judge });
    return { binding, captures, functional, judge };
  }
  function approve(run, overrides = {}) {
    return recordHumanApproval({ ...options, actor: 'human', source: 'local-browser', expectedRevision: run.revision, expectedProjectRevision: run.projectRevision, expectedArtifactHash: run.cycles.at(-1).artifactHash, expectedAcceptanceHash: run.acceptanceHash, handsOnConfirmed: true, handsOnScenarios: contract.humanScenarios.map(s => s.id), ...overrides });
  }
  return { ...options, options, root, write, contract, evidence, approve };
}

test('real run never calls machine pass DONE; hands-on approval is artifact and revision bound', t => {
  const f = fixture(t);
  startRun(f.options); beginCycle(f.options); f.evidence();
  const result = evaluateCycle(f.options);
  assert.equal(result.status, 'AWAITING_HUMAN_APPROVAL');
  assert.equal(result.checks.human, 'NOT_RUN');
  assert.throws(() => f.approve(result, { expectedRevision: result.revision - 1 }), { code: 'STALE_APPROVAL' });
  assert.throws(() => f.approve(result, { handsOnScenarios: [] }), { code: 'HANDS_ON_REQUIRED' });
  assert.throws(() => f.approve(result, { actor: 'ai-test' }), { code: 'HUMAN_REQUIRED' });
  assert.equal(f.approve(result).status, 'DONE');
});
test('AI test can reach awaiting but cannot forge human acceptance', t => {
  const f = fixture(t, { aiTestMode: true });
  startRun(f.options); beginCycle(f.options); f.evidence({ simulated: true });
  const result = evaluateCycle(f.options);
  assert.equal(result.status, 'AWAITING_HUMAN_APPROVAL');
  assert.equal(result.reason, 'AI_TEST_NOT_HUMAN_ACCEPTANCE');
  assert.throws(() => f.approve(result), { code: 'AI_TEST_MODE' });
});
test('actual AI-only pilot rejects simulated judging and cannot enable it on resume', t => {
  const f = fixture(t, { aiTestMode: true, testFixture: false });
  startRun(f.options); beginCycle(f.options);
  assert.throws(() => f.evidence({ simulated: true }), { code: 'SIMULATED_JUDGE' });
  assert.equal(startRun({ ...f.options, testFixture: true }).allowSimulatedJudge, false);
  const result = evaluateCycle(f.options);
  assert.equal(result.checks.visual, 'NOT_RUN');
  assert.equal(result.status, 'RUNNING');
});
test('mutable run metadata cannot erase canonical AI-test provenance to obtain human acceptance', t => {
  const f = fixture(t, { aiTestMode: true });
  startRun(f.options); beginCycle(f.options); f.evidence({ simulated: true });
  const result = evaluateCycle(f.options);
  result.aiTestMode = false;
  f.write('implementation/run.json', result);
  const blocked = getStatus(f.options);
  assert.equal(blocked.status, 'BLOCKED');
  assert.equal(blocked.reason, 'STALE_APPROVAL');
  assert.throws(() => f.approve(blocked), { code: 'HUMAN_NOT_READY' });
});
test('earlier simulated evidence cannot retain a machine pass without explicit fixture policy', t => {
  const f = fixture(t, { aiTestMode: true });
  startRun(f.options); beginCycle(f.options); f.evidence({ simulated: true });
  const result = evaluateCycle(f.options);
  delete result.allowSimulatedJudge;
  fs.unlinkSync(path.join(f.root, 'implementation', 'frozen-evidence-policy.json'));
  f.write('implementation/run.json', result);
  const checked = getStatus(f.options);
  assert.equal(checked.status, 'RUNNING');
  assert.equal(checked.reason, 'SIMULATED_JUDGE');
  assert.equal(checked.checks.visual, 'BLOCKED');
});
test('functional failure cannot be outweighed by visual quality', t => {
  const f = fixture(t);
  startRun(f.options); beginCycle(f.options); f.evidence({ score: 100, failed: ['picking'] });
  const result = evaluateCycle(f.options);
  assert.equal(result.status, 'RUNNING'); assert.equal(result.checks.functional, 'FAIL');
  assert.equal(result.checks.visual, 'PASS');
  assert.throws(() => f.approve(result), { code: 'HUMAN_NOT_READY' });
});
test('missing machine evidence cannot pass, absent check stays NOT_RUN', t => {
  const f = fixture(t);
  startRun(f.options); beginCycle(f.options);
  let result = evaluateCycle(f.options);
  assert.equal(result.checks.visual, 'NOT_RUN');
  assert.equal(result.checks.functional, 'NOT_RUN');
  beginCycle(f.options); f.evidence({ missing: ['animation'] });
  result = evaluateCycle(f.options);
  assert.equal(result.checks.functional, 'NOT_RUN');
  assert.notEqual(result.status, 'AWAITING_HUMAN_APPROVAL');
});
test('cycle budget caps instead of success and resume never resets it', t => {
  const f = fixture(t, { limits: { maxCycles: 2 } });
  const started = startRun(f.options);
  for (let i = 0; i < 2; i++) { beginCycle(f.options); f.evidence({ score: 50 + i * 5 }); evaluateCycle(f.options); }
  const resumed = startRun(f.options);
  assert.equal(resumed.status, 'CAPPED'); assert.equal(resumed.reason, 'CYCLE_LIMIT');
  assert.equal(resumed.cycles.length, 2); assert.equal(resumed.startedAt, started.startedAt); assert.equal(resumed.id, started.id);
  assert.throws(() => beginCycle(f.options), { code: 'CAPPED' });
});
test('six-hour elapsed budget survives idle time and resume', t => {
  const f = fixture(t);
  const started = startRun(f.options);
  started.startedAt = new Date(Date.now() - LIMITS.maxElapsedMs - 1).toISOString();
  f.write('implementation/run.json', started);
  const result = startRun(f.options);
  assert.equal(result.status, 'CAPPED'); assert.equal(result.reason, 'ELAPSED_LIMIT');
  assert.equal(result.startedAt, started.startedAt); assert.equal(result.cycles.length, 0);
});
test('three consecutive non-improvements pause earlier and cannot restart', t => {
  const f = fixture(t);
  startRun(f.options);
  let result;
  for (let i = 0; i < 4; i++) { beginCycle(f.options); f.evidence({ score: 60 }); result = evaluateCycle(f.options); }
  assert.equal(result.status, 'BLOCKED'); assert.equal(result.reason, 'NO_MEANINGFUL_IMPROVEMENT');
  assert.equal(result.noProgress, 3);
  assert.equal(startRun(f.options).cycles.length, 4);
  assert.throws(() => beginCycle(f.options), { code: 'STOPPED' });
});
test('artifact changed after captures invalidates judge and requires a new cycle', t => {
  const f = fixture(t);
  startRun(f.options); beginCycle(f.options); f.evidence();
  f.write('implementation/artifact/index.html', '<canvas>Repair changed pixels</canvas>');
  const result = evaluateCycle(f.options);
  assert.equal(result.checks.visual, 'BLOCKED');
  assert.equal(result.cycles.at(-1).result.invalidation, 'STALE_ARTIFACT');
  assert.equal(beginCycle(f.options).cycles.length, 2);
});
test('awaiting run rejects approval if artifact changes', t => {
  const f = fixture(t);
  startRun(f.options); beginCycle(f.options); f.evidence();
  const result = evaluateCycle(f.options);
  f.write('implementation/artifact/new.js', 'new renderer');
  assert.throws(() => f.approve(result), { code: 'STALE_APPROVAL' });
  assert.equal(getStatus(f.options).status, 'RUNNING');
});
test('recorded evidence, copied captures and frozen acceptance cannot silently change', t => {
  const f = fixture(t);
  startRun(f.options); beginCycle(f.options); f.evidence();
  f.write('evaluations/0001/captures-0.png', 'tampered');
  assert.equal(evaluateCycle(f.options).cycles.at(-1).result.invalidation, 'STALE_EVIDENCE');
  f.contract.visual.minimumScore = 1; f.write('approved/acceptance.json', f.contract);
  const result = getStatus(f.options);
  assert.equal(result.status, 'BLOCKED'); assert.equal(result.reason, 'STALE_APPROVAL');
});
test('cross-cycle stale reports fail and prior evidence is append-only', t => {
  const f = fixture(t);
  startRun(f.options); beginCycle(f.options);
  const prior = f.evidence({ score: 60 });
  assert.throws(() => recordEvidence({ ...f.options, type: 'captures', report: prior.captures }), { code: 'IMMUTABLE_EVIDENCE' });
  evaluateCycle(f.options); beginCycle(f.options);
  assert.throws(() => recordEvidence({ ...f.options, type: 'captures', report: prior.captures }), { code: 'STALE_EVIDENCE' });
});
test('visual design changes and uncalibrated/raised caps are blocked', t => {
  const f = fixture(t);
  startRun(f.options); beginCycle(f.options); f.evidence({ designChangeRequested: true });
  assert.equal(evaluateCycle(f.options).checks.visual, 'FAIL');
  const contract = structuredClone(f.contract);
  contract.limits.maxCycles = 26;
  assert.throws(() => validateContract(contract), { code: 'CONTRACT' });
  contract.limits.maxCycles = 25; contract.visual.calibration.status = 'draft';
  assert.throws(() => validateContract(contract), { code: 'UNCALIBRATED' });
});
test('safe project IDs and cancellation are explicit', t => {
  const f = fixture(t);
  for (const id of ['../escape', 'a/b', 'a\\b', 'C:other', '', 'UPPER']) assert.throws(() => projectPath(f.workspaceRoot, id), { code: 'PROJECT_ID' });
  startRun(f.options); assert.equal(cancelRun(f.options).status, 'CANCELLED');
  assert.equal(startRun(f.options).status, 'CANCELLED');
});
test('DONE cannot survive changed accepted artifact or approval input', t => {
  const f = fixture(t);
  startRun(f.options); beginCycle(f.options); f.evidence();
  assert.equal(f.approve(evaluateCycle(f.options)).status, 'DONE');
  f.write('implementation/artifact/new.js', 'post-acceptance change');
  const result = getStatus(f.options);
  assert.equal(result.status, 'BLOCKED'); assert.equal(result.reason, 'STALE_ARTIFACT');
  assert.equal(result.humanApproval, null);
});
test('misreported PASS with out-of-guard measurements fails', t => {
  const f = fixture(t);
  startRun(f.options); const run = beginCycle(f.options);
  f.write('implementation/incoming/proof.json', { unit: true });
  recordEvidence({ ...f.options, type: 'functional', report: { binding: run.cycles.at(-1).binding, heldOutScenarioIds: f.contract.captures.heldOutScenarioIds, evidenceFiles: ['implementation/incoming/proof.json'], checks: f.contract.checks.map(check => ({ id: check.id, measured: 0, status: 'PASS' })) } });
  assert.equal(evaluateCycle(f.options).checks.functional, 'FAIL');
});
test('empty report, absent raw proof and changed capture identities cannot pass', t => {
  const f = fixture(t);
  startRun(f.options); const run = beginCycle(f.options), binding = run.cycles.at(-1).binding;
  assert.throws(() => recordEvidence({ ...f.options, type: 'captures', report: {} }), { code: 'STALE_EVIDENCE' });
  assert.throws(() => recordEvidence({ ...f.options, type: 'functional', report: { binding, checks: [], evidenceFiles: [] } }), { code: 'MISSING_EVIDENCE' });
  assert.throws(() => recordEvidence({ ...f.options, type: 'captures', report: { binding, seed: 99, viewport: { width: 1920, height: 1080 }, frames: [] } }), { code: 'CAPTURE' });
});
test('independent judge and calibrated authority are mandatory in real runs', t => {
  const f = fixture(t);
  startRun(f.options); beginCycle(f.options);
  assert.throws(() => f.evidence({ simulated: true }), { code: 'SIMULATED_JUDGE' });
  assert.notEqual(evaluateCycle(f.options).checks.visual, 'PASS');
  const contract = structuredClone(f.contract);
  contract.approval.actor = 'ai-test';
  assert.throws(() => validateContract(contract), { code: 'NOT_APPROVED' });
  contract.approval.actor = 'human'; contract.visual.calibration.examples[0].imageHash = 'placeholder';
  assert.throws(() => validateContract(contract), { code: 'UNCALIBRATED' });
});
test('frozen contract and limits cannot be edited in mutable run view', t => {
  const f = fixture(t);
  const run = startRun(f.options);
  run.contract.visual.minimumScore = 1; run.limits.maxCycles = 100;
  f.write('implementation/run.json', run);
  assert.equal(getStatus(f.options).status, 'BLOCKED');
});

function proposed(f, { pending = true, omitMetadata = false } = {}) {
  f.write('approved/acceptance.json', { schemaVersion: 1, authority: { actor: f.contract.approval.actor }, visualIntent: 'Canonical descriptive acceptance remains immutable' });
  const view = { id: 'canonical-overview', camera: { position: [26, 24, 30], target: [0, 0, 0] }, time: 0 };
  f.write('scene/scenarios.json', [view]);
  const scenarios = [view, { id: 'picking-test', kind: 'picking', entityIds: ['a', 'b', 'c'] }, { id: 'reverse-crossing', kind: 'held-out', steps: [{ action: 'camera', preset: 'angle' }, { action: 'pick', entityId: 'a' }] }];
  const draft = structuredClone(f.contract);
  if (pending) {
    draft.approval = { actor: null, approvedAt: null };
    draft.visual.calibration.actor = null;
    draft.visual.calibration.status = 'pending';
  }
  if (omitMetadata) {
    delete draft.approval;
    delete draft.visual.calibration.actor;
    delete draft.visual.calibration.status;
  }
  const proposal = proposeRunnerContract({ ...f.options, contract: draft, scenarios });
  const approval = {
    ...f.options, proposalId: proposal.proposalId, expectedProposalHash: proposal.sha256,
    expectedSourceSpecificationHash: proposal.sourceSpecificationHash, actor: f.contract.approval.actor,
    source: f.contract.approval.actor === 'ai-test' ? 'ai-test' : 'local-browser',
    calibrationConfirmed: true, guardsConfirmed: true,
  };
  return { proposal, approval, scenarios, draft };
}
test('derived draft does not imply approval; explicit approved supplement leaves core files untouched', t => {
  const f = fixture(t, { aiTestMode: true });
  const { proposal, approval } = proposed(f);
  assert.equal(proposal.status, 'DRAFT');
  const paths = ['project.json', 'approved/style-guide.md', 'approved/acceptance.json', 'scene/scene.json', 'scene/scenarios.json'];
  const before = paths.map(relative => fs.readFileSync(path.join(f.root, relative), 'utf8'));
  assert.throws(() => startRun(f.options), { code: 'CONTRACT' });
  assert.throws(() => approveRunnerContract({ ...approval, calibrationConfirmed: false }), { code: 'CALIBRATION_REQUIRED' });
  assert.equal(approveRunnerContract(approval).status, 'APPROVED');
  const run = startRun(f.options);
  assert.equal(run.acceptanceSource, 'implementation/framework-acceptance.json');
  assert.equal(run.checks.visual, 'NOT_RUN'); assert.equal(run.checks.human, 'NOT_RUN');
  assert.deepEqual(paths.map(relative => fs.readFileSync(path.join(f.root, relative), 'utf8')), before);
  beginCycle(f.options); f.evidence({ simulated: true });
  assert.equal(evaluateCycle(f.options).status, 'AWAITING_HUMAN_APPROVAL');
});
test('derived approval cannot mix AI and human provenance or ignore source changes', t => {
  const f = fixture(t, { aiTestMode: true });
  const { approval } = proposed(f);
  assert.throws(() => approveRunnerContract({ ...approval, actor: 'human', source: 'local-browser' }), { code: 'APPROVAL_ACTOR' });
  f.write('approved/style-guide.md', 'Changed canonical visual specification');
  assert.throws(() => approveRunnerContract(approval), { code: 'STALE_SPECIFICATION' });
});
test('explicit approval stamps only actual approval metadata onto an immutable pending draft', t => {
  for (const aiTestMode of [false, true]) {
    const f = fixture(t, { aiTestMode });
    const { proposal, approval, scenarios, draft } = proposed(f, { omitMetadata: aiTestMode });
    const before = fs.readFileSync(path.join(f.root, proposal.path), 'utf8');
    assert.equal(draft.approval?.approvedAt ?? null, null);
    assert.notEqual(draft.visual.calibration.status, 'approved');
    assert.throws(() => validateContract(draft, aiTestMode), { code: 'NOT_APPROVED' });
    assert.throws(() => startRun(f.options), { code: 'CONTRACT' });
    const earliest = Date.now();
    const approved = approveRunnerContract({ ...approval, approvedAt: '1999-01-01T00:00:00Z' });
    const latest = Date.now();
    assert(Date.parse(approved.approval.approvedAt) >= earliest && Date.parse(approved.approval.approvedAt) <= latest);
    const selected = JSON.parse(fs.readFileSync(path.join(f.root, approved.path), 'utf8'));
    const expected = structuredClone(draft);
    expected.approval = { actor: approval.actor, approvedAt: approved.approval.approvedAt };
    expected.visual.calibration.actor = approval.actor;
    expected.visual.calibration.status = 'approved';
    assert.deepEqual(selected.contract, expected, 'No threshold, hash, score or other reviewed content changes');
    assert.deepEqual(selected.scenarios, scenarios);
    assert.equal(fs.readFileSync(path.join(f.root, proposal.path), 'utf8'), before);
    assert.deepEqual(startRun(f.options).contract, expected);
  }
});
test('approval-metadata finalization rejects changed thresholds, calibration examples and scenarios', t => {
  const mutations = [
    selected => { selected.contract.visual.minimumScore = 1; },
    selected => { selected.contract.visual.calibration.examples[0].score++; },
    selected => { selected.contract.visual.calibration.examples[0].imageHash = 'f'.repeat(64); },
    selected => { selected.scenarios[0].time++; },
  ];
  for (const mutate of mutations) {
    const f = fixture(t);
    const { approval } = proposed(f);
    const result = approveRunnerContract(approval);
    const selected = JSON.parse(fs.readFileSync(path.join(f.root, result.path), 'utf8'));
    mutate(selected); f.write(result.path, selected);
    assert.throws(() => startRun(f.options), { code: 'STALE_SPECIFICATION' });
  }
});
test('legacy preapproved derived contracts remain compatible without relaxing their exact proposal match', t => {
  const f = fixture(t);
  const { approval, draft } = proposed(f, { pending: false });
  const result = approveRunnerContract(approval);
  const selected = JSON.parse(fs.readFileSync(path.join(f.root, result.path), 'utf8'));
  delete selected.approvalFinalizationVersion;
  selected.contract = draft;
  f.write(result.path, selected);
  assert.deepEqual(startRun(f.options).contract, draft);
});
test('derived test scenarios preserve canonical views; proposals cannot amend existing run budgets', t => {
  const f = fixture(t);
  const { approval, scenarios } = proposed(f);
  assert.throws(() => proposeRunnerContract({ ...f.options, contract: f.contract, scenarios: scenarios.slice(1) }), { code: 'CANONICAL_SCENARIOS' });
  assert.throws(() => proposeRunnerContract({ ...f.options, contract: f.contract, scenarios: [...scenarios, { id: 'new-design', camera: { position: [10, 10, 10] } }] }), { code: 'CANONICAL_SCENARIOS' });
  assert.throws(() => approveRunnerContract({ ...approval, source: 'ai-test' }), { code: 'APPROVAL_ACTOR' });
  approveRunnerContract(approval);
  assert.throws(() => approveRunnerContract(approval), { code: 'CONTRACT_FROZEN' });
  const run = startRun(f.options);
  assert.throws(() => proposeRunnerContract({ ...f.options, contract: f.contract, scenarios }), { code: 'RUN_EXISTS' });
  assert.equal(startRun(f.options).startedAt, run.startedAt);
});
test('material-only project revision may advance before start without rewriting the derived source', t => {
  const f = fixture(t, { aiTestMode: true });
  const { approval } = proposed(f);
  const project = JSON.parse(fs.readFileSync(path.join(f.root, 'project.json'), 'utf8'));
  project.revision++;
  f.write('project.json', project);
  approveRunnerContract(approval);
  assert.equal(startRun(f.options).projectRevision, project.revision);
});
test('explicit proposal CLI records only a draft and rejects inherited command names', t => {
  const f = fixture(t, { aiTestMode: true });
  const { scenarios } = proposed(f);
  const runner = fileURLToPath(new URL('../scripts/run.mjs', import.meta.url));
  f.write('implementation/incoming/proposal.json', { contract: f.contract, scenarios });
  const result = spawnSync(process.execPath, [runner, 'propose-contract', '--workspace', f.workspaceRoot, '--project', f.projectId, '--file', 'implementation/incoming/proposal.json'], { encoding: 'utf8', shell: false });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, 'DRAFT');
  assert.equal(fs.existsSync(path.join(f.root, 'implementation', 'run.json')), false);
  assert.equal(fs.existsSync(path.join(f.root, 'implementation', 'framework-acceptance.json')), false);
  for (const command of ['constructor', 'toString', 'approve']) {
    const invalid = spawnSync(process.execPath, [runner, command], { encoding: 'utf8', shell: false });
    assert.equal(invalid.status, 1);
    assert.equal(JSON.parse(invalid.stderr).error, 'COMMAND');
  }
});
test('derived proposal, selected contract and frozen scenarios remain hash-bound', t => {
  for (const target of ['proposal', 'selected', 'frozen']) {
    const f = fixture(t, { aiTestMode: true });
    const { proposal, approval } = proposed(f);
    approveRunnerContract(approval);
    startRun(f.options);
    const relative = target === 'proposal' ? proposal.path : target === 'selected' ? 'implementation/framework-acceptance.json' : 'implementation/frozen-scenarios.json';
    const content = JSON.parse(fs.readFileSync(path.join(f.root, relative), 'utf8'));
    if (target === 'frozen') content.push({ id: 'unexpected', kind: 'held-out', steps: [] });
    else content.contract.visual.minimumScore = 1;
    f.write(relative, content);
    assert.equal(getStatus(f.options).status, 'BLOCKED');
  }
});
test('calibration anchors must be actual hash-matching images and remain in the blind packet', t => {
  const f = fixture(t);
  const anchor = f.contract.visual.calibration.examples[0];
  const bytes = fs.readFileSync(path.join(f.root, anchor.imagePath));
  f.write(anchor.imagePath, 'not the reviewed image');
  assert.throws(() => startRun(f.options), { code: 'STALE_CALIBRATION' });
  f.write(anchor.imagePath, bytes);
  startRun(f.options); beginCycle(f.options); f.evidence();
  const run = getStatus(f.options);
  const packet = JSON.parse(fs.readFileSync(path.join(f.root, run.cycles[0].judgePacket.path), 'utf8'));
  assert.equal(packet.calibrationImages.length, f.contract.visual.calibration.examples.length);
  assert.equal(packet.calibrationImages[0].sha256, anchor.imageHash);
  f.write(anchor.imagePath, 'changed after approval');
  assert.equal(getStatus(f.options).status, 'BLOCKED');
});
test('blind packet includes calibration assets identified among unselected project images', t => {
  const f = fixture(t, { aiTestMode: true });
  const project = JSON.parse(fs.readFileSync(path.join(f.root, 'project.json'), 'utf8'));
  for (const [index, anchor] of f.contract.visual.calibration.examples.entries()) {
    const imageId = index === 0 ? 'unselected-fail-image' : 'unselected-pass-image';
    project.rounds[0].variants.push({ id: imageId, imagePath: anchor.imagePath, sha256: anchor.imageHash });
    anchor.id = imageId;
    delete anchor.imagePath;
  }
  f.write('project.json', project);
  const { approval } = proposed(f);
  approveRunnerContract(approval); startRun(f.options); beginCycle(f.options); f.evidence({ simulated: true });
  const run = getStatus(f.options);
  const packet = JSON.parse(fs.readFileSync(path.join(f.root, run.cycles[0].judgePacket.path), 'utf8'));
  assert.equal(packet.calibrationImages.length, 2);
  for (const anchor of f.contract.visual.calibration.examples) {
    assert(!packet.references.some(reference => reference.id === anchor.id));
    const asset = packet.calibrationImages.find(image => image.id === anchor.id);
    assert.equal(asset.sha256, anchor.imageHash);
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(f.root, asset.path))).digest('hex'), anchor.imageHash);
    assert(packet.attachments.some(attachment => attachment.path === asset.path && attachment.sha256 === anchor.imageHash));
  }
});
test('direct approved-source contracts retain their metadata and hash-only anchor compatibility', t => {
  const f = fixture(t);
  const anchor = f.contract.visual.calibration.examples[1];
  anchor.id = 'reviewed-reference-quality';
  anchor.imageHash = createHash('sha256').update(fs.readFileSync(path.join(f.root, 'images', 'direction.png'))).digest('hex');
  delete anchor.imagePath;
  f.write('approved/acceptance.json', f.contract);
  const run = startRun(f.options);
  assert.equal(run.acceptanceSource, 'approved/acceptance.json');
  assert.deepEqual(run.contract, f.contract, 'Direct approval/calibration metadata are not finalized or restamped');
});
test('canonical 4K evidence is additional to the frozen baseline and cannot be omitted or downsampled', t => {
  for (const variant of ['missing', 'downsampled', 'changed-camera', 'correct']) {
    const f = fixture(t);
    const scenario = { id: 'overview', viewport: [1920, 1080], captureViewport: [3840, 2160], camera: f.contract.captures.frames[0].camera, time: 0 };
    f.write('scene/scenarios.json', [scenario]);
    startRun(f.options);
    const cycle = beginCycle(f.options).cycles.at(-1), png = fs.readFileSync(path.join(f.root, 'images', 'direction.png'));
    const frames = f.contract.captures.frames.map(frame => {
      const file = `implementation/incoming/check/${frame.id}.png`; f.write(file, png); return { ...frame, file };
    });
    const [capture] = scenarioCapturePlan([scenario], f.contract.captures);
    const file = 'implementation/incoming/check/canonical-overview.png', high = Buffer.from(png);
    high.writeUInt32BE(3840, 16); high.writeUInt32BE(2160, 20);
    f.write(file, variant === 'downsampled' ? png : high);
    const report = { binding: cycle.binding, seed: f.contract.captures.seed, viewport: { width: 1920, height: 1080 }, frames, scenarioFrames: [{ ...capture, file }] };
    if (variant === 'missing') delete report.scenarioFrames;
    if (variant === 'changed-camera') report.scenarioFrames[0].camera.zoom = 2;
    if (variant !== 'correct') {
      assert.throws(() => recordEvidence({ ...f.options, type: 'captures', report }), { code: 'CAPTURE' });
    } else {
      const result = recordEvidence({ ...f.options, type: 'captures', report });
      const evidence = JSON.parse(fs.readFileSync(path.join(f.root, result.cycles.at(-1).evidence.captures.path)));
      assert.equal(evidence.attachments.length, frames.length + 1);
      const copied = fs.readFileSync(path.join(f.root, evidence.attachments.at(-1).path));
      assert.deepEqual([copied.readUInt32BE(16), copied.readUInt32BE(20)], [3840, 2160]);
      assert.equal(result.contract.captures.width, 1920);
      assert.equal(result.cycles.length, 1);
    }
  }
});
test('pre-supplement v1 run resumes with original identities, scenarios and remaining budgets', t => {
  const f = fixture(t, { limits: { maxCycles: 1 } });
  const original = startRun(f.options);
  const project = JSON.parse(fs.readFileSync(path.join(f.root, 'project.json'), 'utf8'));
  const files = ['approved/style-guide.md', 'approved/acceptance.json', 'scene/scene.json', 'scene/scenarios.json'].map(relative => ({
    path: relative, sha256: createHash('sha256').update(fs.readFileSync(path.join(f.root, relative))).digest('hex'),
  }));
  original.inputHash = hashJSON({ files, references: original.references, approvedIds: ['direction', 'material'], specification: project.specification, projectRevision: project.revision, aiTestMode: false });
  delete original.acceptanceSource; delete original.sourceSpecificationHash; delete original.scenariosHash;
  f.write('implementation/run.json', original);
  fs.unlinkSync(path.join(f.root, 'implementation', 'frozen-scenarios.json'));
  const resumed = startRun(f.options);
  assert.equal(resumed.status, 'RUNNING');
  assert.equal(resumed.id, original.id); assert.equal(resumed.inputHash, original.inputHash); assert.equal(resumed.startedAt, original.startedAt);
  beginCycle(f.options); f.evidence({ score: 60 });
  assert.equal(evaluateCycle(f.options).status, 'CAPPED');
  assert.equal(startRun(f.options).cycles.length, 1);
});
