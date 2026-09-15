import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenarioCapturePlan } from './capture-plan.mjs';

export const LIMITS = Object.freeze({ maxCycles: 25, maxElapsedMs: 6 * 60 * 60 * 1000, noProgressCycles: 3 });
export const CORE_CHECKS = Object.freeze(['orbit', 'pan', 'zoom', 'picking', 'event-contract', 'camera-presets', 'animation', 'scene-loading']);
const INPUTS = ['approved/style-guide.md', 'approved/acceptance.json', 'scene/scene.json', 'scene/scenarios.json'];
const FINAL = new Set(['DONE', 'BLOCKED', 'CAPPED', 'CANCELLED']);
const sha = value => createHash('sha256').update(value).digest('hex');
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const assert = (condition, code, message) => { if (!condition) fail(code, message); };
const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const stable = value => JSON.stringify(value && typeof value === 'object'
  ? Array.isArray(value) ? value.map(item => JSON.parse(stable(item))) : Object.fromEntries(Object.keys(value).sort().map(key => [key, JSON.parse(stable(value[key]))]))
  : value);
export const hashJSON = value => sha(stable(value));

export function safePath(root, relative) {
  assert(typeof relative === 'string' && relative.length > 0 && !path.isAbsolute(relative) &&
    !relative.includes(':') && !relative.includes('\0') && !relative.split(/[\\/]/).some(part => part === '..' || part === '.'),
  'UNSAFE_PATH', `Not a safe relative path: ${relative}`);
  const base = path.resolve(root);
  const target = path.resolve(base, relative);
  assert(target.startsWith(base + path.sep), 'UNSAFE_PATH', 'Path escapes its root');
  let current = base;
  assert(!fs.existsSync(base) || !fs.lstatSync(base).isSymbolicLink(), 'UNSAFE_PATH', 'Symlink root rejected');
  for (const part of path.relative(base, target).split(path.sep)) {
    current = path.join(current, part);
    assert(!fs.existsSync(current) || !fs.lstatSync(current).isSymbolicLink(), 'UNSAFE_PATH', 'Symlink/reparse path rejected');
  }
  return target;
}

export function projectPath(workspaceRoot, projectId) {
  assert(typeof projectId === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(projectId), 'PROJECT_ID', 'Use a lowercase alphanumeric/hyphen project ID (1–64 characters)');
  return safePath(path.resolve(workspaceRoot), path.join('.design-workbench', 'projects', projectId));
}

function artifactIdentity(root) {
  const base = safePath(root, 'implementation/artifact');
  assert(fs.existsSync(base), 'NO_ARTIFACT', 'Build implementation/artifact before beginning a cycle');
  const files = [];
  function walk(directory, relative = '') {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = path.join(relative, entry.name);
      const file = safePath(base, rel);
      if (entry.isDirectory()) walk(file, rel);
      else {
        assert(entry.isFile(), 'UNSAFE_PATH', 'Only regular artifact files are permitted');
        files.push({ path: rel.replaceAll('\\', '/'), sha256: sha(fs.readFileSync(file)) });
      }
    }
  }
  walk(base);
  assert(files.length > 0, 'NO_ARTIFACT', 'Artifact directory is empty');
  return { artifactHash: hashJSON(files), artifactFiles: files };
}
export function getArtifactIdentity(options) { return artifactIdentity(projectPath(options.workspaceRoot, options.projectId)); }

function specificationSource(root, projectId) {
  const project = readJSON(safePath(root, 'project.json'));
  assert(project.schemaVersion === 1 && project.projectId === projectId && Number.isInteger(project.revision), 'PROJECT_SCHEMA', 'Invalid project identity/revision');
  const files = INPUTS.map(relative => ({ path: relative, sha256: sha(fs.readFileSync(safePath(root, relative))) }));
  const directionIds = project.approvedDirectionIds ?? [];
  const directions = (project.rounds ?? []).flatMap(round => round.variants).filter(variant => directionIds.includes(variant.id))
    .map(variant => ({ id: variant.id, sha256: sha(fs.readFileSync(safePath(root, variant.imagePath))) }));
  return {
    project, files,
    sourceSpecificationHash: hashJSON({ projectId, aiTestMode: project.aiTestMode === true, specification: project.specification ?? null, files, directionIds: [...directionIds].sort(), directions }),
  };
}

function calibrationImages(root, contract, project) {
  const images = (project.rounds ?? []).flatMap(round => round.variants ?? []).flatMap(variant =>
    [variant, ...(variant.attempts ?? [])].filter(image => image.imagePath).map(image => ({
      id: variant.id, path: image.imagePath, sha256: image.sha256,
    })));
  const hashes = new Map();
  function imageHash(relative) {
    assert(['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(path.extname(relative).toLowerCase()), 'CALIBRATION_IMAGE', 'Calibration anchors must be image files');
    if (!hashes.has(relative)) {
      const bytes = fs.readFileSync(safePath(root, relative));
      assert(bytes.length > 0, 'STALE_CALIBRATION', 'Calibration image is empty');
      hashes.set(relative, sha(bytes));
    }
    return hashes.get(relative);
  }
  return contract.visual.calibration.examples.map(example => {
    let relative = example.imagePath;
    if (!relative) {
      const identified = images.filter(image => image.id === example.id);
      const candidates = (identified.length ? identified : images).filter(image => !image.sha256 || image.sha256 === example.imageHash);
      relative = candidates.find(image => imageHash(image.path) === example.imageHash)?.path;
    }
    assert(relative, 'MISSING_CALIBRATION', 'Calibration ID/hash must resolve to a project image (selected or unselected), or provide an explicit imagePath');
    assert(imageHash(relative) === example.imageHash, 'STALE_CALIBRATION', 'Calibration image does not match the reviewed hash');
    return { id: example.id, path: relative, sha256: example.imageHash };
  });
}

function finalizeContractApproval(draft, approval) {
  const contract = structuredClone(draft);
  contract.approval = { actor: approval.actor, approvedAt: approval.approvedAt };
  contract.visual.calibration = { ...contract.visual.calibration, actor: approval.actor, status: 'approved' };
  return contract;
}

function inputs(root, projectId) {
  const { project, files, sourceSpecificationHash } = specificationSource(root, projectId);
  assert(project.phase === 'handoff', 'NOT_APPROVED', 'Project must be in handoff phase');
  assert(project.approvedDirectionIds?.length && project.approvedMaterialIds?.length, 'NOT_APPROVED', 'Approve both a direction and materials');
  const approvedIds = new Set([...project.approvedDirectionIds, ...project.approvedMaterialIds]);
  const variants = project.rounds.flatMap(round => round.variants).filter(variant => approvedIds.has(variant.id));
  assert(variants.length === approvedIds.size && variants.every(variant => variant.imagePath), 'MISSING_REFERENCE', 'Every approved reference must resolve to an image');
  const references = variants.map(variant => ({ id: variant.id, path: variant.imagePath, sha256: sha(fs.readFileSync(safePath(root, variant.imagePath))) }));
  const derivedPath = safePath(root, 'implementation/framework-acceptance.json');
  const derived = fs.existsSync(derivedPath) ? readJSON(derivedPath) : null;
  if (derived) {
    assert(derived.status === 'APPROVED' && derived.sourceSpecificationHash === sourceSpecificationHash, 'STALE_SPECIFICATION', 'Derived framework contract is not approved for this exact canonical specification');
    assert(derived.approval?.actor === (project.aiTestMode ? 'ai-test' : 'human') && derived.approval.source === (project.aiTestMode ? 'ai-test' : 'local-browser') &&
      derived.approval.calibrationConfirmed === true && derived.approval.guardsConfirmed === true,
    'NOT_APPROVED', 'Derived framework calibration and guards require explicit approval');
    const proposal = checkedEvidence(root, derived.proposal);
    assert(derived.approvalFinalizationVersion === undefined || derived.approvalFinalizationVersion === 1, 'APPROVAL_SCHEMA', 'Unsupported approval finalization version');
    const expectedContract = derived.approvalFinalizationVersion === 1 ? finalizeContractApproval(proposal.contract, derived.approval) : proposal.contract;
    assert(proposal.proposalId === derived.proposalId && hashJSON(expectedContract) === hashJSON(derived.contract) &&
      hashJSON(proposal.scenarios) === hashJSON(derived.scenarios), 'STALE_SPECIFICATION', 'Selected framework contract differs from its reviewed immutable proposal');
  }
  const contract = derived?.contract ?? readJSON(safePath(root, 'approved/acceptance.json'));
  const scenarios = derived?.scenarios ?? readJSON(safePath(root, 'scene/scenarios.json'));
  validateContract(contract, project.aiTestMode === true);
  const calibration = calibrationImages(root, contract, project);
  const acceptanceSource = derived ? 'implementation/framework-acceptance.json' : 'approved/acceptance.json';
  const acceptanceHash = sha(fs.readFileSync(safePath(root, acceptanceSource)));
  const inputValues = { files, references, approvedIds: [...approvedIds].sort(), specification: project.specification, projectRevision: project.revision, aiTestMode: project.aiTestMode === true };
  return {
    project, contract, scenarios, references, calibration, sourceSpecificationHash, acceptanceSource,
    projectRevision: project.revision,
    acceptanceHash, scenariosHash: hashJSON(scenarios),
    inputHash: hashJSON({ ...inputValues, acceptanceHash }), legacyInputHash: hashJSON(inputValues),
  };
}

export function validateContract(contract, aiTestMode = false) {
  const approvedActor = actor => actor === 'human' || (aiTestMode && actor === 'ai-test');
  assert(contract.schemaVersion === 1 && typeof contract.intent === 'string' && contract.intent.length > 10, 'CONTRACT', 'Contract needs schemaVersion 1 and approved intent');
  assert(approvedActor(contract.approval?.actor) && Number.isFinite(Date.parse(contract.approval.approvedAt)), 'NOT_APPROVED', 'Acceptance must be explicitly approved with a dated approval');
  const visual = contract.visual;
  assert(visual?.calibration?.status === 'approved' && approvedActor(visual.calibration.actor) && visual.calibration.examples?.length >= 2 &&
    visual.calibration.examples.every(example => example.id && example.reason && /^[a-f0-9]{64}$/.test(example.imageHash) && Number.isFinite(example.score) && example.score >= 0 && example.score <= 100),
    'UNCALIBRATED', 'Calibrate at least two visual examples and approve the rubric before starting');
  assert(Number.isFinite(visual.minimumScore) && visual.minimumScore > 0 && visual.minimumScore <= 100 &&
    Number.isFinite(visual.minimumDimensionScore) && visual.minimumDimensionScore > 0 && visual.minimumDimensionScore <= 100 &&
    Number.isFinite(visual.meaningfulImprovement) && visual.meaningfulImprovement > 0, 'CONTRACT', 'Explicit frozen visual score guards required');
  assert(visual.dimensions?.length >= 2 && new Set(visual.dimensions.map(d => d.id)).size === visual.dimensions.length &&
    visual.dimensions.every(d => typeof d.id === 'string' && d.description && Number.isFinite(d.weight) && d.weight > 0), 'CONTRACT', 'Weighted visual dimensions need descriptions and unique IDs');
  const namedItems = items => items?.length && new Set(items.map(item => item.id)).size === items.length &&
    items.every(item => /^[a-z0-9-]+$/.test(item.id) && typeof item.description === 'string' && item.description.length > 5);
  assert(namedItems(visual.invariants) && namedItems(contract.humanScenarios), 'CONTRACT', 'Unique approved visual invariants and hands-on scenarios required');
  assert(Array.isArray(contract.checks) && new Set(contract.checks.map(check => check.id)).size === contract.checks.length &&
    CORE_CHECKS.every(id => contract.checks.some(check => check.id === id)) &&
    contract.checks.every(check => check.measure && ['eq', 'gte', 'lte'].includes(check.operator) && Number.isFinite(check.value)),
  'CONTRACT', 'Core interaction checks and explicit numeric guards required');
  assert(contract.checks.filter(check => CORE_CHECKS.includes(check.id)).every(check => check.value > 0 && ['gte', 'eq'].includes(check.operator)),
    'CONTRACT', 'Core interaction/motion guards must require positive evidence, not permit zero behavior');
  const captures = contract.captures;
  assert(captures?.width === 1920 && captures.height === 1080 && Number.isInteger(captures.seed), 'CONTRACT', 'Baseline captures must use 1920×1080 and a fixed seed');
  assert(captures.frames?.length >= 6 && new Set(captures.frames.map(frame => frame.id)).size === captures.frames.length &&
    captures.frames.every(frame => /^[a-z0-9-]+$/.test(frame.id) && Number.isFinite(frame.time) && frame.time >= 0 &&
      frame.camera?.position?.length === 3 && frame.camera?.target?.length === 3 &&
      [...frame.camera.position, ...frame.camera.target, frame.camera.zoom].every(Number.isFinite) && frame.camera.zoom > 0) &&
    ['overview', 'angle', 'detail', 'selected', 'animation', 'held-out'].every(kind => captures.frames.some(frame => frame.kind === kind)),
  'CONTRACT', 'Fixed camera/time frames must cover overview, angle, detail, selected, animation, held-out views');
  assert(captures.heldOutScenarioIds?.length > 0, 'CONTRACT', 'Held-out pointer/camera sequence required');
  for (const [key, cap] of Object.entries(LIMITS)) {
    const value = contract.limits?.[key] ?? cap;
    assert(Number.isInteger(value) && value > 0 && value <= cap, 'CONTRACT', `Cannot exceed ${key}=${cap}`);
  }
}

function persist(root, run) {
  const filename = safePath(root, 'implementation/run.json');
  const next = `${filename}.${randomUUID()}.new`;
  fs.writeFileSync(next, JSON.stringify(run, null, 2) + '\n', { flag: 'wx' });
  fs.renameSync(next, filename);
}
function writeNew(root, relative, value) {
  const filename = safePath(root, relative);
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  fs.writeFileSync(filename, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  return { path: relative.replaceAll('\\', '/'), sha256: sha(fs.readFileSync(filename)) };
}
function withLock(options, action) {
  const root = projectPath(options.workspaceRoot, options.projectId);
  assert(fs.existsSync(safePath(root, 'project.json')), 'NO_PROJECT', 'The selected project must already exist');
  fs.mkdirSync(safePath(root, 'implementation'), { recursive: true });
  const lock = safePath(root, 'implementation/.run.lock');
  const fd = fs.openSync(lock, 'wx');
  try { return action(root); } finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}
function load(root) {
  const filename = safePath(root, 'implementation/run.json');
  assert(fs.existsSync(filename), 'NO_RUN', 'Start a run first');
  const run = readJSON(filename);
  assert(run.schemaVersion === 1, 'RUN_SCHEMA', 'Unsupported run schema');
  return run;
}
function save(root, run, event, details = {}) {
  run.revision++;
  const at = new Date().toISOString();
  run.updatedAt = at;
  const journal = writeNew(root, `implementation/journal/${String(run.revision).padStart(6, '0')}.json`,
    { event, at, details, revision: run.revision, previous: run.journalHash ?? null, status: run.status });
  run.journalHash = journal.sha256;
  persist(root, run);
  return run;
}
function expire(run) {
  if (!FINAL.has(run.status) && Date.now() - Date.parse(run.startedAt) >= run.limits.maxElapsedMs) {
    run.status = 'CAPPED'; run.reason = 'ELAPSED_LIMIT';
  }
}
function frozen(root, run) {
  const current = inputs(root, run.projectId);
  // Original v1 runs already bind canonical scenarios through their input file hash.
  const legacy = run.scenariosHash === undefined && run.acceptanceSource === undefined && current.acceptanceSource === 'approved/acceptance.json' &&
    current.legacyInputHash === run.inputHash;
  assert((legacy || current.inputHash === run.inputHash) && current.acceptanceHash === run.acceptanceHash, 'STALE_APPROVAL', 'Approved inputs/revision changed; the run cannot silently change its frozen contract');
  assert(run.projectRevision === current.projectRevision && run.aiTestMode === (current.project.aiTestMode === true),
    'STALE_APPROVAL', 'Mutable run metadata cannot change canonical project revision or AI-test provenance');
  assert(hashJSON(current.contract) === hashJSON(run.contract) &&
    hashJSON(readJSON(safePath(root, 'implementation/frozen-acceptance.json'))) === hashJSON(run.contract) &&
    hashJSON(run.limits) === hashJSON({ ...LIMITS, ...run.contract.limits }), 'STALE_APPROVAL', 'Frozen acceptance or limits changed');
  assert(legacy || (current.scenariosHash === run.scenariosHash && hashJSON(readJSON(safePath(root, 'implementation/frozen-scenarios.json'))) === run.scenariosHash),
    'STALE_APPROVAL', 'Frozen executable scenarios changed');
  const policyFile = safePath(root, 'implementation/frozen-evidence-policy.json');
  const policy = fs.existsSync(policyFile) ? readJSON(policyFile) : { allowSimulatedJudge: false };
  assert((run.allowSimulatedJudge ?? false) === policy.allowSimulatedJudge, 'STALE_APPROVAL', 'Frozen evidence policy changed');
  return current;
}
function cycleBinding(run, cycle) {
  return { runId: run.id, cycle: cycle.number, projectRevision: run.projectRevision, inputHash: run.inputHash, acceptanceHash: run.acceptanceHash, artifactHash: cycle.artifactHash };
}
function active(root, run, requireCycle = false) {
  expire(run);
  if (run.status === 'CAPPED') { save(root, run, 'limit'); fail('CAPPED', run.reason); }
  assert(!FINAL.has(run.status), 'STOPPED', `Run is ${run.status}: ${run.reason ?? ''}`);
  frozen(root, run);
  const cycle = run.cycles.at(-1);
  if (requireCycle) {
    assert(cycle && cycle.status === 'OPEN', 'NO_OPEN_CYCLE', 'Begin a cycle first');
    assert(artifactIdentity(root).artifactHash === cycle.artifactHash, 'STALE_ARTIFACT', 'Artifact changed after begin-cycle; evaluate to seal invalid evidence, then begin a fresh cycle');
  }
  return cycle;
}
function checkedEvidence(root, ref) {
  assert(ref && sha(fs.readFileSync(safePath(root, ref.path))) === ref.sha256, 'STALE_EVIDENCE', 'Recorded evidence was modified');
  const record = readJSON(safePath(root, ref.path));
  for (const attachment of record.attachments ?? []) {
    assert(sha(fs.readFileSync(safePath(root, attachment.path))) === attachment.sha256, 'STALE_EVIDENCE', `Evidence attachment changed: ${attachment.path}`);
  }
  return record;
}

export function startRun(options) {
  return withLock(options, root => {
    const filename = safePath(root, 'implementation/run.json');
    if (fs.existsSync(filename)) return reconcile(root, load(root)); // Resume never rewrites counters or startedAt.
    const current = inputs(root, options.projectId);
    assert(options.testFixture !== true || current.project.aiTestMode === true, 'TEST_FIXTURE', 'Synthetic-judge fixtures must be explicitly AI-test projects');
    const run = {
      schemaVersion: 1, id: randomUUID(), projectId: options.projectId, revision: 0,
      projectRevision: current.projectRevision, aiTestMode: current.project.aiTestMode === true,
      allowSimulatedJudge: options.testFixture === true,
      status: 'RUNNING', reason: null, startedAt: new Date().toISOString(),
      limits: { ...LIMITS, ...current.contract.limits }, acceptanceHash: current.acceptanceHash, inputHash: current.inputHash,
      acceptanceSource: current.acceptanceSource, sourceSpecificationHash: current.sourceSpecificationHash, scenariosHash: current.scenariosHash,
      contract: current.contract, references: current.references, cycles: [], noProgress: 0, bestScore: null, bestFunctionalFailures: null,
      checks: { functional: 'NOT_RUN', visual: 'NOT_RUN', human: 'NOT_RUN' }, humanApproval: null,
    };
    writeNew(root, 'implementation/frozen-acceptance.json', current.contract);
    writeNew(root, 'implementation/frozen-scenarios.json', current.scenarios);
    writeNew(root, 'implementation/frozen-evidence-policy.json', { allowSimulatedJudge: run.allowSimulatedJudge });
    return save(root, run, 'start');
  });
}

function noExistingRun(root) {
  assert(!fs.existsSync(safePath(root, 'implementation/run.json')), 'RUN_EXISTS', 'A derived contract cannot reconfigure or reset an existing run');
  assert(!fs.existsSync(safePath(root, 'implementation/framework-acceptance.json')), 'CONTRACT_FROZEN', 'The selected derived framework contract is already immutable');
}
function supplementScenarios(root, scenarios) {
  const canonical = readJSON(safePath(root, 'scene/scenarios.json'));
  assert(scenarios && typeof scenarios === 'object', 'SCENARIOS', 'Explicit executable scenarios required');
  if (Array.isArray(canonical)) {
    assert(Array.isArray(scenarios) && canonical.every(item => scenarios.some(candidate => hashJSON(candidate) === hashJSON(item))),
      'CANONICAL_SCENARIOS', 'Derived scenarios must preserve every canonical view object unchanged and add explicit test entries');
    const additions = scenarios.filter(item => !canonical.some(original => hashJSON(original) === hashJSON(item)));
    assert(additions.every(item => ['picking', 'held-out'].includes(item.kind)) && new Set(scenarios.map(item => item.id)).size === scenarios.length,
      'CANONICAL_SCENARIOS', 'Only uniquely identified picking/held-out additions may supplement canonical scenarios');
  }
}
export function proposeRunnerContract(options) {
  return withLock(options, root => {
    noExistingRun(root);
    const source = specificationSource(root, options.projectId);
    assert(['materials', 'handoff'].includes(source.project.phase) && source.project.approvedDirectionIds?.length, 'NOT_APPROVED', 'Approve a direction and save its canonical specification first');
    const payload = options.contract ? { contract: options.contract, scenarios: options.scenarios } : readJSON(safePath(root, options.file));
    assert(payload.contract?.schemaVersion === 1 && payload.contract.visual && Array.isArray(payload.contract.checks), 'CONTRACT', 'Proposal needs an explicit numeric framework contract');
    supplementScenarios(root, payload.scenarios);
    const proposalId = `contract-${randomUUID()}`;
    const proposal = writeNew(root, `implementation/contract-proposals/${proposalId}.json`, {
      schemaVersion: 1, proposalId, status: 'DRAFT', createdAt: new Date().toISOString(),
      sourceProjectRevision: source.project.revision, sourceSpecificationHash: source.sourceSpecificationHash,
      contract: payload.contract, scenarios: payload.scenarios,
    });
    return { ...proposal, proposalId, status: 'DRAFT', sourceProjectRevision: source.project.revision, sourceSpecificationHash: source.sourceSpecificationHash };
  });
}

// This approves only the derived rubric/test supplement, never the implementation or backend materials.
export function approveRunnerContract(options) {
  return withLock(options, root => {
    noExistingRun(root);
    assert(/^contract-[a-f0-9-]{36}$/.test(options.proposalId), 'PROPOSAL_ID', 'Use an existing proposal ID');
    const source = specificationSource(root, options.projectId);
    const expectedActor = source.project.aiTestMode ? 'ai-test' : 'human';
    assert(options.actor === expectedActor && options.source === (source.project.aiTestMode ? 'ai-test' : 'local-browser'),
      'APPROVAL_ACTOR', 'AI-test contract approval and real local-browser approval must remain distinct');
    assert(options.calibrationConfirmed === true && options.guardsConfirmed === true, 'CALIBRATION_REQUIRED', 'Explicit calibration and guard review required; draft creation is not approval');
    const proposalPath = `implementation/contract-proposals/${options.proposalId}.json`;
    const bytes = fs.readFileSync(safePath(root, proposalPath)), proposal = JSON.parse(bytes);
    assert(sha(bytes) === options.expectedProposalHash && proposal.sourceSpecificationHash === options.expectedSourceSpecificationHash &&
      proposal.sourceSpecificationHash === source.sourceSpecificationHash, 'STALE_SPECIFICATION', 'Proposal or canonical specification changed since review');
    const approval = { actor: options.actor, source: options.source, approvedAt: new Date().toISOString(), calibrationConfirmed: true, guardsConfirmed: true };
    const contract = finalizeContractApproval(proposal.contract, approval);
    validateContract(contract, source.project.aiTestMode === true);
    supplementScenarios(root, proposal.scenarios);
    calibrationImages(root, contract, source.project);
    const approved = writeNew(root, 'implementation/framework-acceptance.json', {
      schemaVersion: 1, status: 'APPROVED', proposalId: options.proposalId, approvalFinalizationVersion: 1,
      sourceSpecificationHash: source.sourceSpecificationHash,
      proposal: { path: proposalPath, sha256: sha(bytes) },
      contract, scenarios: proposal.scenarios, approval,
    });
    return { ...approved, status: 'APPROVED', proposalId: options.proposalId, sourceSpecificationHash: source.sourceSpecificationHash, approval };
  });
}

function reconcile(root, run) {
  if (FINAL.has(run.status) && run.status !== 'DONE') return run;
  const old = JSON.stringify(run);
  expire(run);
  if (!FINAL.has(run.status) || run.status === 'DONE') {
    try { frozen(root, run); } catch (error) {
      run.status = 'BLOCKED'; run.reason = error.code ?? 'MISSING_APPROVED_INPUT'; run.checks = { functional: 'BLOCKED', visual: 'BLOCKED', human: 'NOT_RUN' };
    }
  }
  if (run.status === 'AWAITING_HUMAN_APPROVAL' || run.status === 'DONE') {
    try {
      const cycle = run.cycles.at(-1);
      const result = machineResult(root, run, cycle);
      assert(result.functional === 'PASS' && result.visual === 'PASS', 'MACHINE_FAILURE', 'Final machine gates no longer pass');
      checkedEvidence(root, cycle.evaluation);
    } catch (error) {
      run.status = run.status === 'DONE' ? 'BLOCKED' : 'RUNNING'; run.reason = error.code ?? 'MISSING_EVIDENCE';
      run.checks = { functional: 'BLOCKED', visual: 'BLOCKED', human: 'NOT_RUN' };
      run.humanApproval = null;
      if (run.status === 'RUNNING' && run.cycles.length >= run.limits.maxCycles) { run.status = 'CAPPED'; run.reason = 'CYCLE_LIMIT'; }
    }
  }
  return JSON.stringify(run) === old ? run : save(root, run, 'reconciled');
}
export function getStatus(options) { return withLock(options, root => reconcile(root, load(root))); }

export function beginCycle(options) {
  return withLock(options, root => {
    const run = reconcile(root, load(root));
    const previous = active(root, run);
    assert(!previous || previous.status === 'EVALUATED', 'OPEN_CYCLE', 'Evaluate/seal current cycle before opening another');
    assert(run.status !== 'AWAITING_HUMAN_APPROVAL', 'HUMAN_REQUIRED', 'Run passed machine gates; await real hands-on review');
    if (run.cycles.length >= run.limits.maxCycles) {
      run.status = 'CAPPED'; run.reason = 'CYCLE_LIMIT'; return save(root, run, 'limit');
    }
    const cycle = {
      number: run.cycles.length + 1, status: 'OPEN', startedAt: new Date().toISOString(),
      ...artifactIdentity(root), evidence: {},
    };
    run.cycles.push(cycle); run.reason = null;
    run.checks = { functional: 'NOT_RUN', visual: 'NOT_RUN', human: 'NOT_RUN' };
    cycle.binding = cycleBinding(run, cycle);
    writeNew(root, `evaluations/${String(cycle.number).padStart(4, '0')}/artifact.json`, { binding: cycle.binding, files: cycle.artifactFiles });
    return save(root, run, 'begin-cycle', cycle.binding);
  });
}

function attach(root, directory, type, report) {
  const captureFrames = type === 'captures' ? [...report.frames, ...(report.scenarioFrames ?? [])] : [];
  const sources = type === 'captures' ? captureFrames.map(frame => frame.file) : type === 'functional' ? report.evidenceFiles : [];
  assert(Array.isArray(sources), 'MISSING_EVIDENCE', 'Report must include evidence files');
  const attachments = sources.map((relative, index) => {
    assert(typeof relative === 'string' && relative.replaceAll('\\', '/').startsWith('implementation/incoming/'), 'UNSAFE_PATH', 'New evidence must be inside implementation/incoming/');
    const source = safePath(root, relative);
    const bytes = fs.readFileSync(source);
    assert(bytes.length > 0, 'MISSING_EVIDENCE', 'Empty evidence is not proof');
    const extension = path.extname(source).toLowerCase();
    assert(['.png', '.json', '.webm', '.txt'].includes(extension), 'EVIDENCE_TYPE', 'Use PNG, JSON, WebM, or text evidence');
    if (type === 'captures') {
      assert(extension === '.png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'CAPTURE', 'Capture must be a PNG');
      const viewport = index < report.frames.length ? report.viewport : captureFrames[index].captureViewport;
      assert(bytes.length >= 24 && bytes.readUInt32BE(16) === viewport.width && bytes.readUInt32BE(20) === viewport.height, 'CAPTURE', 'Actual PNG size does not match the required capture viewport');
    }
    const destination = `${directory}/${type}-${index}${extension}`;
    fs.copyFileSync(source, safePath(root, destination), fs.constants.COPYFILE_EXCL);
    return { source: relative, path: destination, sha256: sha(bytes) };
  });
  return attachments;
}

export function recordEvidence(options) {
  return withLock(options, root => {
    const run = load(root);
    const cycle = active(root, run, true);
    const { type } = options;
    assert(['captures', 'functional', 'judge'].includes(type), 'EVIDENCE_TYPE', 'Unknown evidence type');
    assert(!cycle.evidence[type], 'IMMUTABLE_EVIDENCE', 'Evidence is append-only; begin a new cycle to replace it');
    const report = options.report ?? readJSON(safePath(root, options.file));
    assert(report.binding && hashJSON(report.binding) === hashJSON(cycle.binding), 'STALE_EVIDENCE', 'Report binding does not match this cycle/artifact/approval');
    if (type === 'captures') {
      const spec = run.contract.captures;
      assert(report.seed === spec.seed && report.viewport?.width === spec.width && report.viewport?.height === spec.height, 'CAPTURE', 'Capture seed/viewport mismatch');
      assert(Array.isArray(report.frames) && hashJSON(report.frames.map(({ file, ...frame }) => frame)) === hashJSON(spec.frames), 'CAPTURE', 'Capture camera/time/frame definitions must match the frozen contract');
      const scenarioFrames = scenarioCapturePlan(frozen(root, run).scenarios, { width: spec.width, height: spec.height });
      assert(Array.isArray(report.scenarioFrames ?? []) &&
        hashJSON((report.scenarioFrames ?? []).map(({ file, ...frame }) => frame)) === hashJSON(scenarioFrames),
      'CAPTURE', 'Every explicit canonical scenario viewport/captureViewport must have exact supplemental evidence');
    } else if (type === 'functional') {
      assert(report.evidenceFiles?.length && Array.isArray(report.checks), 'MISSING_EVIDENCE', 'Functional report needs check measurements and raw evidence');
      assert(new Set(report.checks.map(check => check.id)).size === report.checks.length &&
        report.checks.every(check => ['NOT_RUN', 'PASS', 'FAIL', 'BLOCKED'].includes(check.status) && Number.isFinite(check.measured)), 'CHECKS', 'Unique checks with numeric measurements and status required');
      assert(report.heldOutScenarioIds && hashJSON(report.heldOutScenarioIds) === hashJSON(run.contract.captures.heldOutScenarioIds), 'HELD_OUT', 'Held-out path evidence is required');
    } else {
      assert(cycle.judgePacket, 'NO_PACKET', 'Record captures and functional evidence before requesting blind judgment');
      const packet = checkedEvidence(root, cycle.judgePacket);
      assert(report.packetHash === cycle.judgePacket.sha256, 'STALE_EVIDENCE', 'Judge must bind the current blind packet hash');
      assert(report.contextPolicy === 'references-intent-rubric-captures-tests-only' && report.independentContext === true && report.model && report.verdict,
        'JUDGE_CONTEXT', 'Judge must attest independent context with no builder rationale/prior scores');
      assert(typeof report.simulated === 'boolean', 'JUDGE_CONTEXT', 'Judge must explicitly declare whether the report is simulated');
      assert(report.simulated !== true || (run.aiTestMode && run.allowSimulatedJudge === true), 'SIMULATED_JUDGE', 'Mock judgments require a run explicitly created as an isolated test fixture; AI-test mode alone does not permit them');
      assert(packet.binding.artifactHash === cycle.artifactHash, 'STALE_EVIDENCE', 'Packet artifact mismatch');
      assert(report.dimensions && run.contract.visual.dimensions.every(d => Number.isFinite(report.dimensions[d.id]) && report.dimensions[d.id] >= 0 && report.dimensions[d.id] <= 100),
        'JUDGE', 'Judge scores required for every frozen dimension');
      assert(Array.isArray(report.invariants) && report.invariants.length === run.contract.visual.invariants.length &&
        report.invariants.every((item, index) => item.id === run.contract.visual.invariants[index].id && typeof item.pass === 'boolean' && item.evidence),
      'JUDGE', 'Judge must assess each approved invariant with capture evidence');
      assert(report.motionLimitationAcknowledged === true && typeof report.designChangeRequested === 'boolean', 'JUDGE', 'Judge must acknowledge still-image motion limits and explicitly report design changes');
    }
    const directory = `evaluations/${String(cycle.number).padStart(4, '0')}`;
    const attachments = attach(root, directory, type, report);
    cycle.evidence[type] = writeNew(root, `${directory}/${type}.json`, { binding: cycle.binding, report, attachments });
    if (cycle.evidence.captures && cycle.evidence.functional && !cycle.judgePacket) {
      const current = frozen(root, run);
      const refs = current.references.map((ref, index) => {
        const destination = `${directory}/reference-${index}${path.extname(ref.path)}`;
        fs.copyFileSync(safePath(root, ref.path), safePath(root, destination), fs.constants.COPYFILE_EXCL);
        return { id: ref.id, path: destination, sha256: ref.sha256 };
      });
      const calibration = current.calibration.map((ref, index) => {
        const destination = `${directory}/calibration-${index}${path.extname(ref.path)}`;
        fs.copyFileSync(safePath(root, ref.path), safePath(root, destination), fs.constants.COPYFILE_EXCL);
        return { id: ref.id, path: destination, sha256: ref.sha256 };
      });
      cycle.judgePacket = writeNew(root, `${directory}/blind-judge-packet.json`, {
        binding: cycle.binding,
        instructions: 'Independent context only. Do not read project/run history, source, builder rationale or previous scores. Judge design intent, coherence and quality, not pixel matching inconsistent generated art. Flag deviations from approved design for human approval. Still images cannot prove fluid motion or interaction; inspect supplied functional/video evidence, state limitations.',
        intent: run.contract.intent, styleGuide: fs.readFileSync(safePath(root, 'approved/style-guide.md'), 'utf8'),
        canonicalScene: readJSON(safePath(root, 'scene/scene.json')),
        canonicalScenarios: readJSON(safePath(root, 'scene/scenarios.json')),
        canonicalAcceptance: readJSON(safePath(root, 'approved/acceptance.json')),
        acceptanceSource: current.acceptanceSource,
        rubric: run.contract.visual, references: refs, calibrationImages: calibration,
        captures: checkedEvidence(root, cycle.evidence.captures),
        functional: checkedEvidence(root, cycle.evidence.functional),
        attachments: [...refs, ...calibration],
      });
    }
    return save(root, run, 'record-evidence', { cycle: cycle.number, type, sha256: cycle.evidence[type].sha256 });
  });
}

function machineResult(root, run, cycle) {
  assert(artifactIdentity(root).artifactHash === cycle.artifactHash, 'STALE_ARTIFACT', 'Artifact changed since captures/evaluation');
  const records = Object.fromEntries(Object.entries(cycle.evidence).map(([type, ref]) => [type, checkedEvidence(root, ref).report]));
  if (cycle.judgePacket) checkedEvidence(root, cycle.judgePacket);
  if (records.judge) {
    assert(typeof records.judge.simulated === 'boolean', 'JUDGE_CONTEXT', 'Persisted judge must explicitly declare simulation provenance');
    assert(!records.judge.simulated || (run.aiTestMode && run.allowSimulatedJudge === true),
      'SIMULATED_JUDGE', 'A persisted mock judgment cannot pass a run that requires actual independent judging');
  }
  const checks = run.contract.checks.map(guard => {
    const observed = records.functional?.checks.find(check => check.id === guard.id);
    if (!observed) return { id: guard.id, status: 'NOT_RUN' };
    const measured = observed.measured;
    const meets = guard.operator === 'eq' ? measured === guard.value : guard.operator === 'gte' ? measured >= guard.value : measured <= guard.value;
    return { id: guard.id, status: observed.status === 'PASS' && meets ? 'PASS' : observed.status === 'BLOCKED' ? 'BLOCKED' : 'FAIL', measured };
  });
  const functional = checks.every(check => check.status === 'PASS') ? 'PASS' : checks.some(check => check.status === 'NOT_RUN') ? 'NOT_RUN' : 'FAIL';
  const judge = records.judge;
  let score = null;
  let visual = 'NOT_RUN';
  if (judge && records.captures && records.functional) {
    const rubric = run.contract.visual;
    const weight = rubric.dimensions.reduce((sum, d) => sum + d.weight, 0);
    score = rubric.dimensions.reduce((sum, d) => sum + d.weight * judge.dimensions[d.id], 0) / weight;
    visual = score >= rubric.minimumScore && rubric.dimensions.every(d => judge.dimensions[d.id] >= rubric.minimumDimensionScore) &&
      judge.invariants.every(invariant => invariant.pass) && !judge.designChangeRequested && judge.verdict === 'PASS' ? 'PASS' : 'FAIL';
  }
  return { checks, functional, visual, score, functionalFailures: checks.filter(check => check.status !== 'PASS').length };
}

export function evaluateCycle(options) {
  return withLock(options, root => {
    const run = load(root);
    const cycle = active(root, run);
    assert(cycle && cycle.status === 'OPEN', 'NO_OPEN_CYCLE', 'Only an open cycle can be evaluated');
    let result;
    try { result = machineResult(root, run, cycle); }
    catch (error) {
      result = { checks: [], functional: 'BLOCKED', visual: 'BLOCKED', score: null, functionalFailures: run.contract.checks.length, invalidation: error.code ?? 'MISSING_EVIDENCE' };
    }
    cycle.result = result; cycle.status = 'EVALUATED'; cycle.completedAt = new Date().toISOString();
    cycle.evaluation = writeNew(root, `evaluations/${String(cycle.number).padStart(4, '0')}/evaluation.json`, { binding: cycle.binding, ...result });
    run.checks = { functional: result.functional, visual: result.visual, human: 'NOT_RUN' };
    const improved = !result.invalidation && result.score !== null &&
      (run.bestScore === null || result.score >= run.bestScore + run.contract.visual.meaningfulImprovement ||
        result.functionalFailures < run.bestFunctionalFailures);
    run.noProgress = improved ? 0 : run.noProgress + 1;
    if (improved) {
      run.bestScore = Math.max(result.score, run.bestScore ?? 0);
      run.bestFunctionalFailures = Math.min(result.functionalFailures, run.bestFunctionalFailures ?? Infinity);
    }
    if (result.functional === 'PASS' && result.visual === 'PASS') {
      run.status = 'AWAITING_HUMAN_APPROVAL'; run.reason = run.aiTestMode ? 'AI_TEST_NOT_HUMAN_ACCEPTANCE' : 'HANDS_ON_REQUIRED';
    } else if (run.cycles.length >= run.limits.maxCycles) {
      run.status = 'CAPPED'; run.reason = 'CYCLE_LIMIT';
    } else if (run.noProgress >= run.limits.noProgressCycles) {
      run.status = 'BLOCKED'; run.reason = 'NO_MEANINGFUL_IMPROVEMENT';
    } else { run.status = 'RUNNING'; run.reason = result.invalidation ?? 'REPAIR_REQUIRED'; }
    expire(run);
    return save(root, run, 'evaluate', { cycle: cycle.number, result });
  });
}

// Only the trusted human-facing local browser boundary should invoke this API. There is deliberately no CLI approval.
export function recordHumanApproval(options) {
  return withLock(options, root => {
    const run = reconcile(root, load(root));
    assert(!run.aiTestMode, 'AI_TEST_MODE', 'AI-only pilot cannot receive human acceptance');
    assert(options.actor === 'human' && options.source === 'local-browser', 'HUMAN_REQUIRED', 'Human browser approval required');
    assert(run.revision === options.expectedRevision && run.projectRevision === options.expectedProjectRevision &&
      run.acceptanceHash === options.expectedAcceptanceHash && run.cycles.at(-1)?.artifactHash === options.expectedArtifactHash,
    'STALE_APPROVAL', 'Human approval is not bound to the current run, contract and artifact');
    assert(run.status === 'AWAITING_HUMAN_APPROVAL', 'HUMAN_NOT_READY', 'All machine gates must pass first');
    const current = machineResult(root, run, run.cycles.at(-1));
    assert(current.functional === 'PASS' && current.visual === 'PASS', 'MACHINE_FAILURE', 'Machine gates no longer pass');
    expire(run);
    if (run.status === 'CAPPED') { save(root, run, 'limit'); fail('CAPPED', run.reason); }
    assert(options.handsOnConfirmed === true && run.contract.humanScenarios.every(scenario => options.handsOnScenarios?.includes(scenario.id)),
      'HANDS_ON_REQUIRED', 'Human must exercise and confirm every frozen hands-on scenario');
    run.humanApproval = { actor: 'human', source: 'local-browser', at: new Date().toISOString(), artifactHash: options.expectedArtifactHash, acceptanceHash: options.expectedAcceptanceHash, scenarios: options.handsOnScenarios };
    run.status = 'DONE'; run.reason = 'HUMAN_ACCEPTED'; run.checks.human = 'PASS';
    writeNew(root, 'implementation/human-approval.json', run.humanApproval);
    return save(root, run, 'human-approval');
  });
}

export function cancelRun(options) {
  return withLock(options, root => {
    const run = load(root);
    assert(!FINAL.has(run.status), 'STOPPED', 'Terminal run cannot be rewritten');
    run.status = 'CANCELLED'; run.reason = 'EXPLICIT_CANCELLATION';
    return save(root, run, 'cancel');
  });
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  const allowed = new Set(['workspace', 'project', 'type', 'file']);
  const flags = {};
  for (let i = 0; i < args.length; i += 2) {
    assert(args[i].startsWith('--') && allowed.has(args[i].slice(2)) && args[i + 1] && !args[i + 1].startsWith('--'), 'ARGUMENT', 'Use explicit --workspace --project [--type --file] arguments');
    flags[args[i].slice(2)] = args[i + 1];
  }
  const api = { start: startRun, status: getStatus, 'begin-cycle': beginCycle, record: recordEvidence, evaluate: evaluateCycle, cancel: cancelRun, 'propose-contract': proposeRunnerContract };
  assert(Object.hasOwn(api, command), 'COMMAND', 'Commands: propose-contract, start, status, begin-cycle, record, evaluate, cancel. Human approval is browser-only.');
  const run = api[command]({ workspaceRoot: flags.workspace ?? process.cwd(), projectId: flags.project, type: flags.type, file: flags.file });
  console.log(JSON.stringify(run, null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(JSON.stringify({ error: error.code ?? 'ERROR', message: error.message })); process.exitCode = 1; }
}
