import test from 'node:test';
import assert from 'node:assert/strict';
import { Business } from '../src/business.mjs';
import { WORKSPACES } from '../src/model.mjs';
import { PRESENTATION_SCENES, PresentationSession, presentationReport, renderPresentationScene, renderPresentationGuide, renderPresentationControls, presentationBackdrop } from '../src/presentation.mjs';
import { PRESENTATION_ARCHITECTURE, renderArchitectureSvg } from '../src/presentation-architecture.mjs';
import { presentationCameraPose } from '../src/motion.mjs';

const scene = id => PRESENTATION_SCENES.find(item => item.id === id);
function businessFixture() {
  const state = { mode: 'work', workspace: 'Trade', selectedId: 'shipment-034' };
  const business = new Business({ state: () => state, render() {}, notify() {}, detail() {}, select() {} });
  business.config = { mode: 'local' }; business.selected = 'SHP-034';
  business.principal = { roles: ['importer-a.operator'] };
  business.snapshot = {
    ruleset: 'synthetic-v1', insights: { ledger: { completeTotalEUR: null } },
    shipments: [{ shipment: { id: 'SHP-034' }, status: 'Ready', inputRevision: 3,
      document: { name: 'retained.xlsx', digest: 'source-v1' }, reconciliation: { status: 'Matched' },
      calculation: { inputHash: 'input-v1' } }],
    declaration: { revision: 1, status: 'Draft', artifact: { digest: 'artifact-v1', ruleset: 'synthetic-v1',
      lines: [{ id: 'SHP-034', inputRevision: 3, sourceHash: 'source-v1', result: { inputHash: 'input-v1' } }] } },
  };
  business.command = () => assert.fail('Guidance must not invoke a business command.');
  business.request = () => assert.fail('Guidance must not issue API requests.');
  return { business, state, get: id => {
    state.workspace = scene(id).workspace;
    return presentationReport(scene(id), business, state, WORKSPACES);
  } };
}

test('approved opening, guided roles, architecture and close form one stable sequence', () => {
  const ids = PRESENTATION_SCENES.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.slice(0, 4), ['opening', 'economics', 'foundation', 'outcome']);
  assert.ok(ids.indexOf('source') < ids.indexOf('funding'));
  assert.ok(ids.indexOf('receipt') < ids.indexOf('order'));
  assert.ok(ids.indexOf('recommendation') < ids.indexOf('mechanisms'));
  assert.deepEqual(ids.slice(-12), ['mechanisms', 'history', 'ledger', 'extension', 'agent-runtime',
    'paid-io', 'scaling', 'resilience', 'azure-data', 'azure', 'proof', 'decision']);
  for (const item of PRESENTATION_SCENES) {
    assert.ok(Object.isFrozen(item));
    assert.ok(item.note && item.title);
    if (item.kind === 'live') assert.ok(item.cue && item.workspace);
    else {
      const html = renderPresentationScene(item);
      assert.match(html, /presentation-heading/);
      assert.doesNotMatch(html, /presentation-notes|Presenter notes|assumptions and boundaries/);
      assert.doesNotMatch(html, /data-business=|data-action="(?:file|finance-review)"/);
    }
  }
  assert.match(renderPresentationScene(scene('economics')), /Assignment hypotheses and targets, not achieved savings or ROI/);
  assert.doesNotMatch(renderPresentationScene(scene('opening')), /CEO|CFO|CTO/);
});

test('each presentation scene uses actual atlas presets or an anchored port without mutating selection', () => {
  const source = { cameraConventions: { presets: {
    overview: { position: [8, 68, 66], target: [3, 0, -1], zoom: 1 },
    'reverse-network': { position: [-35, 54, -48], target: [3, 0, -1], zoom: 1 },
  } } };
  const original = structuredClone(source), poses = new Set();
  for (const step of PRESENTATION_SCENES) {
    const backdrop = presentationBackdrop(step, source, id => {
      assert.match(id, /^port-(sines|ain-sokhna|barcelona|odesa|tangier)$/);
      return { target: [12, .17, 25], radius: 2 };
    });
    assert.equal(backdrop.id, step.id);
    assert.ok(backdrop.label);
    assert.ok(backdrop.pose.position.every(Number.isFinite));
    poses.add(JSON.stringify(backdrop.pose));
  }
  assert.ok(poses.size >= 6);
  assert.deepEqual(source, original);
});

test('the cinematic presentation camera slows its pace without losing its arc or loop continuity', () => {
  const base = { position: [10, 12, 18], target: [0, 0, 0], zoom: 1.2 };
  const original = structuredClone(base);
  assert.deepEqual(presentationCameraPose(base, 0), base);
  assert.notDeepEqual(presentationCameraPose(base, 3), base);
  const atFiveSeconds = presentationCameraPose(base, 5);
  const yaw = pose => Math.atan2(pose.position[0] - pose.target[0], pose.position[2] - pose.target[2]);
  const travel = Math.abs(yaw(atFiveSeconds) - yaw(base));
  assert.ok(travel > .17 && travel < .19, 'About 10 degrees in five seconds, calmer than the previous 15 degrees.');
  for (const [time, direction] of [[24, 1], [72, -1]]) {
    const pose = presentationCameraPose(base, time);
    assert.ok(Math.abs(yaw(pose) - yaw(base) - direction * .55) < 1e-9, 'Preserve the full cinematic arc.');
    assert.ok(Math.abs(pose.position[1] - base.position[1] * (1 + direction * .14)) < 1e-9);
  }
  assert.ok(Math.abs(presentationCameraPose(base, 48).zoom - base.zoom * .84) < 1e-9);
  for (let time = 0; time <= 192; time += .25) {
    const pose = presentationCameraPose(base, time), next = presentationCameraPose(base, time + 1 / 30);
    assert.deepEqual(pose.target, base.target);
    assert.ok(Math.abs(pose.position[1] - base.position[1]) <= base.position[1] * .14 + 1e-9);
    assert.ok(pose.zoom <= base.zoom && pose.zoom >= base.zoom * .84 - 1e-9);
    assert.ok(Math.hypot(...pose.position.map((value, index) => value - next.position[index])) < .03,
      'Cinematic travel must not jump between successive frames.');
  }
  const end = presentationCameraPose(base, 96);
  assert.ok(Math.hypot(...end.position.map((value, index) => value - base.position[index])) < 1e-9);
  assert.deepEqual(base, original);
  assert.throws(() => presentationCameraPose(base, NaN), /finite/);
});

test('technical diagrams connect real responsibilities and describe benefits and limitations', () => {
  for (const [id, graph] of Object.entries(PRESENTATION_ARCHITECTURE)) {
    const ids = graph.nodes.map(item => item.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const edge of graph.edges) {
      assert.ok(ids.includes(edge.from) && ids.includes(edge.to));
      assert.ok(edge.points.length >= 2);
      assert.ok(edge.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)
        && x >= 0 && x <= graph.width && y >= 0 && y <= graph.height));
    }
    assert.ok(graph.nodes.every(node => node.x >= 0 && node.y >= 0
      && node.x + node.width <= graph.width && node.y + node.height <= graph.height));
    const svg = renderArchitectureSvg(id);
    assert.match(svg, /<svg.*role="img"/);
    assert.match(svg, /<title/);
    assert.equal((svg.match(/data-architecture-edge=/g) ?? []).length, graph.edges.length);
    assert.equal(graph.benefits.length, 3);
    assert.ok(graph.sources.length && graph.boundary);
    assert.match(renderPresentationScene(scene(id)), /data-architecture=/);
  }
  assert.match(PRESENTATION_ARCHITECTURE.history.boundary, /One transaction/);
  assert.match(PRESENTATION_ARCHITECTURE.ledger.boundary, /not signatures.*unlocked/);
  assert.match(PRESENTATION_ARCHITECTURE.extension.boundary, /proposed, not deployed/);
  assert.match(PRESENTATION_ARCHITECTURE.scaling.boundary, /still cost money/);
  assert.match(PRESENTATION_ARCHITECTURE.resilience.boundary, /not multi-region/);
  assert.match(PRESENTATION_ARCHITECTURE.azure.boundary, /API: 1.*Business: 0-1.*Execution: 0-2/);
  const agent = PRESENTATION_ARCHITECTURE['agent-runtime'];
  assert.match(agent.nodes.find(node => node.id === 'runner').title, /Orchestration/);
  assert.match(agent.boundary, /not exactly-once/);
  assert.ok(agent.edges.some(edge => edge.from === 'results' && edge.to === 'runner' && edge.dashed));
  assert.ok(!PRESENTATION_ARCHITECTURE['paid-io'].edges.some(edge => edge.from === 'unknown'));
  const rebuild = PRESENTATION_ARCHITECTURE.history.edges.filter(edge => edge.dashed);
  assert.equal(rebuild.length, 1);
  assert.equal(rebuild[0].from, 'events');
  assert.equal(rebuild[0].to, 'state');
  assert.match(rebuild[0].label, /rebuild only/);
  assert.ok(PRESENTATION_ARCHITECTURE['azure-data'].edges.some(edge =>
    edge.from === 'digests' && edge.to === 'audit' && edge.label === 'read prior'));
  assert.match(PRESENTATION_ARCHITECTURE['paid-io'].benefits.flat().join(' '), /Known 429 rejection/);
  assert.match(scene('azure').lead, /Dispatch view/);
  assert.match(scene('ledger').note, /Observed.*37368/);
});

test('technical narrative leads with principles and keeps Azure products at the end', () => {
  const technical = PRESENTATION_SCENES.filter(item => item.technical);
  assert.equal(technical.length, 10);
  assert.deepEqual(technical.slice(-2).map(item => item.id), ['azure-data', 'azure']);
  for (const item of technical) {
    const graph = PRESENTATION_ARCHITECTURE[item.id];
    const visible = [item.section, item.title, item.lead, ...graph.nodes.map(node => node.title),
      ...graph.edges.map(edge => edge.label), ...graph.benefits.flat(), graph.boundary,
      ...(graph.groups ?? []).map(group => group.label)].join(' ');
    assert.ok(visible.split(/\s+/).filter(Boolean).length <= 45, `${item.id} must stay a spacious speaker-led slide.`);
    assert.ok(graph.nodes.length >= 3 && graph.nodes.length <= 5);
    assert.ok(graph.nodes.every(node => graph.edges.some(edge => edge.from === node.id || edge.to === node.id)),
      `${item.id} has an unexplained disconnected component.`);
    if (!item.id.startsWith('azure'))
      assert.doesNotMatch(visible, /Azure|Foundry|Container Apps|Service Bus|Document Intelligence/);
  }
  assert.match(scene('agent-runtime').note, /nondeterministic.*different from idempotency/i);
  assert.match(scene('paid-io').note, /at-least-once.*unknown.*must not blindly/i);
  assert.match(scene('ledger').note, /not personal signatures.*unlocked, not immutable WORM/i);
  assert.match(scene('azure').note, /do not deploy a Durable Functions Function App/i);
  assert.match(scene('resilience').note, /not.*production availability guarantee|not proof of uninterrupted service/i);
});

test('live guidance is read-only and distinguishes retained state from a new repair', () => {
  const { business, get } = businessFixture(), before = structuredClone(business.snapshot);
  assert.equal(get('exception').status, 'recorded');
  assert.match(get('exception').text, /already Ready/);
  assert.match(get('exception').cue, /no new repair/);
  assert.match(get('source').text, /retained.xlsx/);
  assert.match(get('reconciliation').text, /currently matched/);
  assert.equal(get('impact').status, 'observed');
  assert.deepEqual(business.snapshot, before);
  business.snapshot.shipments[0].status = 'NeedsReview';
  business.snapshot.shipments[0].exception = { message: 'Missing indirect evidence.' };
  assert.equal(get('exception').status, 'observed');
  assert.match(get('exception').text, /Missing indirect/);
});

test('missing connection, login, fixture or commercial integration never substitutes proof', () => {
  const { business, state, get } = businessFixture();
  assert.equal(presentationReport(scene('source'), null, state, WORKSPACES).status, 'unavailable');
  const principal = business.principal; business.principal = null;
  assert.match(get('source').label, /Sign-in/);
  business.principal = principal; business.snapshot.shipments = [];
  assert.equal(get('source').status, 'unavailable');
  assert.match(get('source').text, /no other shipment is substituted/);
  assert.equal(get('order').status, 'attention');
  assert.match(get('order').text, /read-back has not loaded/);
});

test('source repair needs an extracted required fact and its actual anchor, not an upload click', () => {
  const { business, get } = businessFixture(), item = business.snapshot.shipments[0];
  assert.equal(get('repair').status, 'attention');
  item.status = 'EvidenceQueued';
  assert.equal(get('repair').status, 'pending');
  item.status = 'NeedsReview'; item.evidence = { facts: { indirect: '0.09' }, fields: [] };
  assert.equal(get('repair').status, 'attention');
  item.evidence.fields = [{ name: 'indirect', value: '0.09', anchor: 'Evidence!A9:B9' }];
  assert.equal(get('repair').status, 'recorded');
  assert.match(get('repair').text, /Customs matching and approvals remain separate/);
  assert.doesNotMatch(renderPresentationGuide(scene('repair'), get('repair'), business), /Get corrected synthetic/);
});

test('another selected entity and navigation away remain explicit rather than borrowing evidence', () => {
  const { business, state } = businessFixture();
  state.workspace = 'Finance';
  assert.match(presentationReport(scene('source'), business, state, WORKSPACES).label, /Outside/);
  state.workspace = 'Evidence';
  business.snapshot.shipments.push({ shipment: { id: 'SHP-026' } });
  business.selected = 'SHP-026';
  assert.match(presentationReport(scene('source'), business, state, WORKSPACES).label, /Another import/);
});

test('real role and exact-revision read-back govern funding and declarant guidance', () => {
  const { business, get } = businessFixture();
  assert.equal(get('funding').status, 'attention');
  assert.match(get('funding').text, /lacks.*Finance role/);
  business.principal.roles = ['importer-b.finance'];
  assert.equal(get('funding').status, 'attention');
  business.principal.roles = ['importer-a.finance'];
  assert.equal(get('funding').status, 'observed');
  assert.match(get('funding').target, /data-business="finance"/);
  business.snapshot.declaration.finance = { digest: 'artifact-v1' };
  assert.equal(get('funding').status, 'recorded');
  assert.equal(get('declarant').status, 'attention');
  business.principal.roles = ['importer-a.declarant'];
  assert.match(get('declarant').target, /data-business="approve"/);
  business.snapshot.declaration.approval = { digest: 'artifact-v1' };
  assert.equal(get('declarant').status, 'recorded');
  business.snapshot.shipments[0].inputRevision++;
  assert.equal(get('funding').status, 'attention');
  assert.equal(get('declarant').status, 'attention');
});

test('receipt guidance never treats pending, unknown or stale artifacts as current filing proof', () => {
  const { business, get } = businessFixture(), declaration = business.snapshot.declaration;
  assert.equal(get('receipt').status, 'attention');
  declaration.finance = declaration.approval = { digest: 'artifact-v1' };
  business.principal.roles = ['importer-a.declarant'];
  assert.match(get('receipt').target, /data-business="file"/);
  for (const status of ['Dispatching', 'OutcomeUnknown']) {
    declaration.status = status;
    assert.equal(get('receipt').status, 'pending');
    assert.match(get('receipt').text, /Do not submit again/);
  }
  declaration.status = 'FiledSimulated';
  declaration.receipt = { digest: 'wrong-artifact', id: 'SIMULATED-1' };
  assert.notEqual(get('receipt').status, 'recorded');
  declaration.receipt.digest = 'artifact-v1';
  assert.equal(get('receipt').status, 'recorded');
  assert.match(get('receipt').target, /data-business="export"/);
  business.snapshot.shipments[0].inputRevision++;
  assert.equal(get('receipt').status, 'attention');
  assert.match(get('receipt').text, /historical receipt/);
});

test('in-flight actions and actual errors stay visible, without click-based completion', () => {
  const { business, get } = businessFixture();
  business.busy = true;
  assert.equal(get('source').status, 'pending');
  business.busy = false; business.feedback = { kind: 'error', message: 'Read-back unavailable; do not retry blindly.' };
  assert.equal(get('source').status, 'attention');
  assert.match(get('source').text, /Read-back unavailable/);
});

test('commercial guidance uses only the supplied read-back and does not start investigations', () => {
  const { business, state } = businessFixture(); state.workspace = 'Commercial';
  const workspaces = [...WORKSPACES, 'Commercial'];
  assert.equal(presentationReport(scene('order'), business, state, workspaces).status, 'attention');
  business.commercial = { snapshot: { catalog: {}, cases: [], runs: [] } };
  for (const id of ['order', 'investigation', 'recommendation']) {
    const result = presentationReport(scene(id), business, state, workspaces);
    assert.equal(result.status, 'attention');
    assert.equal(result.label, 'Commercial inputs not loaded');
    assert.match(result.target, /commercial-seed/);
  }
  business.commercial.snapshot.catalog.order = { goal: 'Explicit synthetic order' };
  assert.match(presentationReport(scene('order'), business, state, workspaces).target, /data-commercial-field="goal"/);
  assert.match(presentationReport(scene('investigation'), business, state, workspaces).target, /commercial-start/);
  business.commercial.snapshot.runs.push({ id: 'retained-run' });
  assert.match(presentationReport(scene('investigation'), business, state, workspaces).target, /commercial-select/);
  assert.match(presentationReport(scene('recommendation'), business, state, workspaces).text, /does not infer run success/);
});

test('navigation captures once, changes only scenes and restores the original work context', () => {
  const original = { selected: 'SHP-026', camera: [1, 2, 3], role: 'not part of captured authentication' };
  const visits = []; let captures = 0, restored, busy = false;
  const session = new PresentationSession({
    capture: () => { captures++; return structuredClone(original); },
    restore: context => { restored = context; }, navigate: item => visits.push(item.id), isBusy: () => busy,
  });
  session.start(); session.start();
  assert.equal(captures, 1);
  session.step(1); assert.equal(session.scene.id, 'economics');
  session.go('source'); session.step(1, true);
  assert.deepEqual([...session.skipped], ['source']);
  session.step(-1); assert.equal(session.scene.id, 'source');
  assert.throws(() => session.go('invented'), /Unknown/);
  busy = true;
  for (const navigate of [() => session.go('opening'), () => session.step(1), () => session.exit()])
    assert.throws(navigate, /current action/);
  assert.equal(session.scene.id, 'source');
  busy = false; session.exit();
  assert.deepEqual(restored, original);
  assert.equal(session.active, false);
  assert.equal(session.context, null);
  session.start(); assert.equal(captures, 2);
  assert.equal(session.scene.id, 'source', 'Re-entry preserves the narrative position, not a forced replay.');
  session.go('decision'); session.step(1);
  assert.equal(session.scene.id, 'decision');
});

test('guide escapes backend text and displays unavailable steps as explicit skips', () => {
  const { business, get } = businessFixture();
  business.feedback = { kind: 'error', message: '<img src=x onerror=alert(1)>' };
  const result = get('source'), html = renderPresentationGuide(scene('source'), result, business);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /Local synthetic demo/);
  const controls = renderPresentationControls({ scene: scene('source'), skipped: new Set(['outcome']) }, result, true);
  assert.match(controls, /1 skipped/);
  assert.match(controls, /data-presentation="skip" disabled/);
  assert.doesNotMatch(controls, /data-business=|data-presentation="next"/);
});
