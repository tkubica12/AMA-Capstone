import test from 'node:test';
import assert from 'node:assert/strict';
import { Business } from '../src/business.mjs';
import { WORKSPACES } from '../src/model.mjs';
import { PRESENTATION_SCENES, PresentationSession, presentationReport, presentationValue, renderPresentationScene, renderPresentationGuide, renderPresentationControls, presentationBackdrop, slideScale, SLIDE_REFERENCE } from '../src/presentation.mjs';
import { PRESENTATION_ARCHITECTURE, renderArchitectureSvg } from '../src/presentation-architecture.mjs';
import { settleProgress, presentationSettlePose, PRESENTATION_SETTLE_SECONDS } from '../src/motion.mjs';
import { portfolioFigures, effortEstimate, businessCase, growthFigures, BUSINESS_CASE } from '../src/presentation-figures.mjs';

const scene = id => PRESENTATION_SCENES.find(item => item.id === id);
const shipment = (id, extra = {}) => ({ shipment: { id, mass: '1000', massUnit: 't', customs: { revision: 1 } }, status: 'Ready', inputRevision: 3,
  document: { name: `${id}.pdf`, digest: `source-${id}` }, reconciliation: { status: 'Matched' }, evidence: { facts: { indirect: '0.08' }, fields: [] },
  calculation: { inputHash: `input-${id}`, exposureEUR: '100.00' }, ...extra });
function businessFixture({ role = 'operator', mode = 'local' } = {}) {
  const state = { mode: 'work', workspace: 'Trade', selectedId: 'shipment-034' };
  const business = new Business({ state: () => state, render() {}, notify() {}, detail() {}, select() {} });
  business.config = { mode }; business.selected = 'SHP-034'; business.role = role;
  business.principal = { roles: ['importer-a.operator', `importer-a.${role}`] };
  business.snapshot = {
    ruleset: 'synthetic-v1', insights: { ledger: { completeTotalEUR: null } },
    shipments: [shipment('SHP-034', { evidence: { facts: { indirect: '0.09' }, fields: [{ name: 'indirect', value: '0.09', anchor: 'Evidence!B9' }] } })],
    declaration: { revision: 1, status: 'Draft', artifact: { digest: 'artifact-v1', ruleset: 'synthetic-v1', financeProposal: { fundingEUR: '100.00' },
      lines: [{ id: 'SHP-034', inputRevision: 3, sourceHash: 'source-SHP-034', result: { inputHash: 'input-SHP-034' } }] } },
  };
  business.growth.snapshot = { catalog: null, supply: [], runs: [], offers: [] };
  business.command = () => assert.fail('Guidance must not invoke a business command.');
  business.request = () => assert.fail('Guidance must not issue API requests.');
  return { business, state, get: id => {
    state.workspace = scene(id).workspace;
    return presentationReport(scene(id), business, state, WORKSPACES);
  } };
}

test('opening, role-based demo, results, growth, architecture and close form one stable sequence', () => {
  const ids = PRESENTATION_SCENES.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.slice(0, 4), ['opening', 'economics', 'foundation', 'cast']);
  assert.deepEqual(ids.slice(4, 13), ['arrive', 'gap', 'repair', 'customs', 'verified', 'draft', 'funding', 'sign', 'file']);
  assert.deepEqual(ids.slice(13, 16), ['results', 'business-case', 'next-level']);
  assert.deepEqual(ids.slice(16, 22), ['radar', 'scan', 'opportunities', 'offer', 'offer-approval', 'growth-result']);
  assert.deepEqual(ids.slice(-12), ['mechanisms', 'history', 'ledger', 'extension', 'agent-runtime',
    'paid-io', 'scaling', 'resilience', 'azure-data', 'azure', 'options', 'decision']);
  for (const item of PRESENTATION_SCENES) {
    assert.ok(Object.isFrozen(item));
    assert.ok(item.note && item.title);
    if (item.kind === 'live') assert.ok(item.cue && item.workspace && item.role && WORKSPACES.includes(item.workspace));
    else {
      const html = renderPresentationScene(item);
      assert.match(html, /presentation-heading/);
      assert.match(html, /Synthetic pilot data/);
      assert.doesNotMatch(html, /presentation-notes|Presenter notes|assumptions and boundaries/);
      assert.doesNotMatch(html, /data-business=|data-action="(?:file|finance-review)"/);
    }
  }
  const roles = PRESENTATION_SCENES.filter(item => item.kind === 'live').map(item => item.role);
  assert.deepEqual([...new Set(roles)], ['operator', 'finance', 'declarant', 'commercial', 'finance'].filter((role, index, all) => all.indexOf(role) === index));
  assert.match(renderPresentationScene(scene('cast')), /Mariana Silva.*Sofia Costa.*Miguel Santos.*Inês Ferreira/s);
  assert.match(renderPresentationScene(scene('economics')), /Figures from your brief/);
  assert.doesNotMatch(renderPresentationScene(scene('opening')), /CEO|CFO|CTO/);
});

test('every scene has a distinct resting shot from its predecessor without mutating the atlas', () => {
  const source = { cameraConventions: { presets: {
    overview: { position: [8, 68, 66], target: [3, 0, -1], zoom: 1 },
    'reverse-network': { position: [-35, 54, -48], target: [3, 0, -1], zoom: 1 },
  } } };
  const original = structuredClone(source), poses = [];
  for (const step of PRESENTATION_SCENES) {
    const backdrop = presentationBackdrop(step, source, id => {
      assert.match(id, /^port-(sines|ain-sokhna|barcelona|odesa|tangier)$/);
      return { target: [12, .17, 25], radius: 2 };
    });
    assert.equal(backdrop.id, step.id);
    assert.ok(backdrop.label);
    assert.ok([...backdrop.pose.position, ...backdrop.pose.target, backdrop.pose.zoom].every(Number.isFinite));
    assert.equal(backdrop.offset, step.kind === 'live' ? .23 : .32, `${step.id} 3D focus must clear the slide`);
    poses.push(JSON.stringify(backdrop.pose));
  }
  for (let index = 1; index < poses.length; index++)
    assert.notEqual(poses[index], poses[index - 1], `${PRESENTATION_SCENES[index].id} must move away from the previous shot`);
  assert.ok(new Set(poses).size >= 20);
  assert.deepEqual(source, original);
});

test('slides scale uniformly from the 1920x1080 reference, limited by the tighter axis', () => {
  assert.equal(slideScale(1920, 1080), 1);
  assert.ok(Math.abs(slideScale(3840, 2160) - 3756 / 1836) < 1e-9);
  assert.ok(Math.abs(slideScale(2560, 1440) - 2476 / 1836) < 1e-9);
  assert.ok(Math.abs(slideScale(1366, 768) - 624 / 936) < 1e-9, 'short screens are height-limited');
  assert.ok(Math.abs(slideScale(3440, 1440) - 1296 / 936) < 1e-9, 'ultrawide screens are height-limited');
  assert.deepEqual(SLIDE_REFERENCE, { width: 1836, height: 936, rail: 84, chrome: 144 });
});

test('scene motion launches briskly, decelerates smoothly and stops at the resting shot', () => {
  assert.equal(settleProgress(0), 0);
  assert.equal(settleProgress(PRESENTATION_SETTLE_SECONDS), 1);
  assert.equal(settleProgress(PRESENTATION_SETTLE_SECONDS * 3), 1);
  assert.throws(() => settleProgress(NaN), /finite/);
  const step = PRESENTATION_SETTLE_SECONDS / 600, speeds = [];
  for (let time = 0; time < PRESENTATION_SETTLE_SECONDS; time += step) speeds.push((settleProgress(time + step) - settleProgress(time)) / step);
  assert.ok(speeds.every((speed, index) => speed >= 0 && (index === 0 || Math.abs(speed - speeds[index - 1]) < .02)), 'Monotone and smooth');
  const peak = speeds.indexOf(Math.max(...speeds)) * step;
  assert.ok(peak > .3 && peak < PRESENTATION_SETTLE_SECONDS * .25, 'Peak speed early in the scene');
  assert.ok(settleProgress(PRESENTATION_SETTLE_SECONDS * .5) > .9, 'Most travel happens in the first half');
  assert.ok(speeds.at(-1) < 1e-6, 'Arrives at rest');
  const from = { position: [60, 40, 70], target: [0, 0, 0], zoom: 1 }, to = { position: [32, 9, 14], target: [30, .2, 10], zoom: 1.1 };
  const original = structuredClone([from, to]);
  const start = presentationSettlePose(from, to, 0);
  assert.ok(Math.hypot(...start.position.map((value, index) => value - from.position[index])) < 1e-9);
  assert.deepEqual(presentationSettlePose(from, to, PRESENTATION_SETTLE_SECONDS), to);
  let previous = start;
  for (let time = 1 / 60; time <= PRESENTATION_SETTLE_SECONDS; time += 1 / 60) {
    const pose = presentationSettlePose(from, to, time);
    assert.ok(Math.hypot(...pose.position.map((value, index) => value - previous.position[index])) < 1.5, 'No jump between frames');
    previous = pose;
  }
  const middle = presentationSettlePose(from, to, 1.2);
  assert.ok(Math.hypot(...middle.position.map((v, i) => v - middle.target[i])) > 20, 'Long hops lift the camera mid-flight');
  assert.deepEqual([from, to], original);
});

test('live figures come from persisted read-back and stated assumptions', () => {
  assert.equal(portfolioFigures({ shipments: [] }), null);
  const snapshot = { declaration: { status: 'FiledSimulated' }, shipments: [
    shipment('SHP-001', { calculation: { exposureEUR: '40.00' }, comparison: { default: { exposureEUR: '100.00' } }, evidence: { facts: {}, verification: {} } }),
    shipment('SHP-002', { calculation: { exposureEUR: '50.00' }, shipment: { id: 'SHP-002', mass: '3000', massUnit: 't', customs: { revision: 2 } }, document: { name: 'SHP-002-clean.xlsx' } }),
  ] };
  const figures = portfolioFigures(snapshot);
  assert.equal(figures.baselineEUR, 150); assert.equal(figures.achievedEUR, 90); assert.equal(figures.savingEUR, 60);
  assert.equal(figures.verified, 1); assert.equal(figures.verifiedTonnes, 1000); assert.equal(figures.tonnes, 4000);
  assert.ok(Math.abs(figures.unitReduction - .6) < 1e-12);
  assert.equal(figures.resolved, 2); assert.equal(figures.filed, true);
  const effort = effortEstimate(6, 2);
  assert.ok(effort.manualHours > effort.assistedHours && effort.reduction > .7 && effort.reduction < .9);
  const plan = businessCase(.6);
  assert.equal(plan.measured, true);
  assert.equal(plan.year1SavingsEUR, BUSINESS_CASE.annualDefaultExposureEUR * BUSINESS_CASE.coverage.year1 * .6);
  assert.ok(Math.abs(plan.shareOfExposure - .12) < 1e-12);
  assert.equal(plan.firstCycleNetEUR, plan.year1SavingsEUR - plan.year1Cost);
  assert.equal(plan.cashPositiveInFirstCycle, true);
  assert.ok(plan.coverageForBrief[0] < plan.coverageForBrief[1]);
  assert.equal(businessCase(null).reduction, BUSINESS_CASE.referenceReduction);
  assert.equal(businessCase(null).measured, false);
  for (const value of [0, -.2]) {
    const honest = businessCase(value);
    assert.equal(honest.measured, true);
    assert.equal(honest.reduction, value, 'A measured zero or negative reduction is never replaced by the reference.');
    assert.equal(honest.cashPositiveInFirstCycle, false);
    assert.equal(honest.coverageForBrief, null);
  }
  assert.equal(growthFigures({ runs: [] }), null);
  assert.deepEqual(growthFigures({ offers: [{ status: 'Approved' }], runs: [{ id: 'r', artifact: { opportunities: [{}, {}], declined: [{}], needsFacts: [],
    totals: { revenueEUR: '1000.00', marginEUR: '100.00' } } }] }), { runId: 'r', opportunities: 2, declined: 1, needsFacts: 0, revenueEUR: 1000, marginEUR: 100, approvedOffers: 1 });
  const { business } = businessFixture();
  business.snapshot = snapshot;
  assert.match(renderPresentationScene(scene('results'), business), /CBAM cost -40%/);
  assert.match(renderPresentationScene(scene('business-case'), business), /measured in this run/);
  assert.match(renderPresentationScene(scene('results')), /Not measured yet/);
  assert.match(presentationValue(scene('verified'), business), /EUR 150 on defaults, EUR 90 verified/);
  assert.match(presentationValue(scene('customs'), business), /1 matched automatically, 1 after a reviewed decision: 2 of 2 reconciled/);
  assert.match(presentationValue(scene('arrive'), business), /Estimated manual entry saved.*time model/);
  assert.match(renderPresentationScene(scene('results'), business), /Effort \(modelled\)/);
  assert.match(renderPresentationScene(scene('business-case'), business), /Cash-positive in the first cycle.*Feb-Sep 2027/s);
  assert.doesNotMatch(renderPresentationScene(scene('business-case'), business), /[Pp]ayback/);
  assert.match(renderPresentationScene(scene('decision')), /Approve a 12-week pilot.*Owner: CFO office/);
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


test('the next person is handed over, never silently switched by navigation', () => {
  const { business, get } = businessFixture({ role: 'operator' });
  const result = get('funding');
  assert.equal(result.status, 'handoff');
  assert.match(result.label, /Sofia Costa/);
  const html = renderPresentationGuide(scene('funding'), result, business);
  assert.match(html, /Hand over to Sofia Costa/);
  assert.match(html, /data-business="role-finance"/);
  business.role = 'finance';
  assert.equal(get('funding').status, 'observed');
  assert.match(get('funding').target, /data-business="finance"/);
  const azure = businessFixture({ role: 'operator', mode: 'azure' });
  assert.equal(azure.get('funding').status, 'attention');
  assert.match(azure.get('funding').label, /Finance role required/);
  assert.doesNotMatch(renderPresentationGuide(scene('funding'), azure.get('funding'), azure.business), /data-business="role-/);
});

test('compliance guidance reads persisted state and stays read-only', () => {
  const { business, get } = businessFixture(), before = structuredClone(business.snapshot);
  assert.equal(get('gap').status, 'recorded');
  assert.match(get('gap').text, /already has its corrected source/);
  assert.equal(get('repair').status, 'recorded');
  assert.equal(get('customs').status, 'recorded');
  assert.equal(get('draft').status, 'recorded');
  assert.deepEqual(business.snapshot, before);
  const item = business.snapshot.shipments[0];
  item.status = 'NeedsReview'; item.evidence = null; item.exception = { message: 'Missing critical field indirect.' };
  assert.equal(get('gap').status, 'observed');
  assert.match(get('gap').text, /Missing critical field indirect/);
  assert.equal(get('repair').status, 'attention');
  assert.match(get('repair').target, /business-upload/);
  item.status = 'EvidenceQueued';
  assert.equal(get('repair').status, 'pending');
  business.snapshot.shipments = [];
  assert.match(get('arrive').target, /data-business="seed"/);
  assert.match(get('gap').text, /not loaded yet/);
});

test('verified-data step targets the received reports and reports the saving once attached', () => {
  const { business, get } = businessFixture();
  business.snapshot.shipments = ['SHP-026', 'SHP-031', 'SHP-034', 'SHP-040'].map(id => shipment(id));
  assert.equal(get('verified').status, 'attention');
  assert.match(get('verified').target, /verify-received/);
  for (const row of business.snapshot.shipments) {
    row.evidence.verification = {}; row.comparison = { default: { exposureEUR: '300.00' } };
  }
  assert.equal(get('verified').status, 'recorded');
  assert.match(get('verified').text, /EUR 1k on default values, EUR 400 verified/);
});

test('missing connection, login or workspace never substitutes proof', () => {
  const { business, state, get } = businessFixture();
  assert.equal(presentationReport(scene('gap'), null, state, WORKSPACES).status, 'unavailable');
  const principal = business.principal; business.principal = null;
  assert.match(get('gap').label, /Sign-in/);
  business.principal = principal;
  state.workspace = 'Finance';
  assert.match(presentationReport(scene('gap'), business, state, WORKSPACES).label, /Outside/);
  assert.equal(presentationReport(scene('radar'), business, { ...state, workspace: 'Growth' }, WORKSPACES.filter(item => item !== 'Growth')).status, 'unavailable');
});

test('approvals and filing guidance follow exact-revision read-back', () => {
  const { business, get } = businessFixture({ role: 'finance' });
  business.snapshot.declaration.finance = { digest: 'artifact-v1' };
  assert.equal(get('funding').status, 'recorded');
  business.role = 'declarant';
  assert.match(get('sign').target, /data-business="approve"/);
  business.snapshot.declaration.approval = { digest: 'artifact-v1' };
  assert.equal(get('sign').status, 'recorded');
  assert.match(get('file').target, /data-business="file"/);
  for (const status of ['Dispatching', 'OutcomeUnknown']) {
    business.snapshot.declaration.status = status;
    assert.equal(get('file').status, 'pending');
  }
  business.snapshot.declaration.status = 'FiledSimulated';
  business.snapshot.declaration.receipt = { digest: 'artifact-v1', id: 'SIMULATED-1' };
  assert.equal(get('file').status, 'recorded');
  assert.match(get('file').target, /data-business="export"/);
  business.snapshot.shipments[0].inputRevision++;
  assert.equal(get('file').status, 'attention');
  assert.equal(get('sign').status, 'attention');
});

test('growth guidance uses only the radar read-back and never starts a scan by itself', () => {
  const { business, get } = businessFixture({ role: 'commercial' });
  business.growth.snapshot = null;
  assert.equal(get('radar').label, 'Loading');
  business.growth.snapshot = { catalog: null, supply: [], runs: [], offers: [] };
  assert.match(get('radar').target, /growth-seed/);
  business.growth.snapshot.catalog = { signals: [{}, {}], revision: 1 };
  assert.match(get('radar').target, /growth-scan/);
  const run = { id: 'r1', status: 'Scanning', turns: 2, toolCalls: 9, progress: { toolCalls: 9 }, artifact: null };
  business.growth.snapshot.runs = [run];
  assert.equal(get('scan').status, 'pending');
  assert.match(get('scan').text, /9 tool calls/);
  assert.equal(get('opportunities').status, 'pending');
  Object.assign(run, { status: 'Concluded', artifact: { opportunities: [{ id: 'OPP-1' }], declined: [{}], needsFacts: [{}], totals: { revenueEUR: '10.00', marginEUR: '2.00' } } });
  assert.equal(get('opportunities').status, 'observed');
  assert.match(get('offer').target, /growth-offer/);
  business.growth.snapshot.offers = [{ id: 'OFR-1', status: 'Draft', customer: 'Demo X', tonnes: '10', pricePerTonneEUR: '1.00', totalEUR: '10.00', internal: { marginEUR: '2.00' } }];
  assert.match(get('offer').target, /growth-submit/);
  business.growth.snapshot.offers[0].status = 'Submitted';
  assert.equal(get('offer-approval').status, 'handoff');
  business.role = 'finance';
  assert.match(get('offer-approval').target, /growth-approve/);
  business.growth.snapshot.offers[0].status = 'Approved';
  assert.equal(get('offer-approval').status, 'recorded');
  assert.match(get('offer-approval').text, /nothing was sent/);
});

test('in-flight actions and actual errors stay visible, without click-based completion', () => {
  const { business, get } = businessFixture();
  business.busy = true;
  assert.equal(get('gap').status, 'pending');
  business.busy = false; business.feedback = { kind: 'error', message: 'Read-back unavailable; do not retry blindly.' };
  assert.equal(get('gap').status, 'attention');
  assert.match(get('gap').text, /Read-back unavailable/);
});

test('navigation captures once, changes only scenes and restores the original work context', () => {
  const original = { selected: 'SHP-026', camera: [1, 2, 3] };
  const visits = []; let captures = 0, restored, busy = false;
  const session = new PresentationSession({
    capture: () => { captures++; return structuredClone(original); },
    restore: context => { restored = context; }, navigate: item => visits.push(item.id), isBusy: () => busy,
  });
  session.start(); session.start();
  assert.equal(captures, 1);
  session.step(1); assert.equal(session.scene.id, 'economics');
  session.go('gap'); session.step(1, true);
  assert.deepEqual([...session.skipped], ['gap']);
  session.step(-1); assert.equal(session.scene.id, 'gap');
  assert.throws(() => session.go('invented'), /Unknown/);
  busy = true;
  for (const navigate of [() => session.go('opening'), () => session.step(1), () => session.exit()])
    assert.throws(navigate, /current action/);
  busy = false; session.exit();
  assert.deepEqual(restored, original);
  assert.equal(session.active, false);
  session.start(); assert.equal(captures, 2);
  assert.equal(session.scene.id, 'gap', 'Re-entry preserves the narrative position.');
  session.go('decision'); session.step(1);
  assert.equal(session.scene.id, 'decision');
});

test('guide escapes backend text and offers explicit skips for blocked live steps', () => {
  const { business, get } = businessFixture();
  business.feedback = { kind: 'error', message: '<img src=x onerror=alert(1)>' };
  const result = get('gap'), html = renderPresentationGuide(scene('gap'), result, business);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /Local demo people/);
  const controls = renderPresentationControls({ scene: scene('gap'), skipped: new Set(['arrive']) }, result, true);
  assert.match(controls, /1 skipped/);
  assert.match(controls, /data-presentation="skip" disabled/);
  assert.doesNotMatch(controls, /data-business=|data-presentation="next"/);
  const handoff = renderPresentationControls({ scene: scene('funding'), skipped: new Set() }, { status: 'handoff' });
  assert.match(handoff, /data-presentation="skip"/);
});
