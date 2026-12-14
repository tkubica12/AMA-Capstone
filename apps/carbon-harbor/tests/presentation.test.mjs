import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Business } from '../src/business.mjs';
import { WORKSPACES } from '../src/model.mjs';
import { PRESENTATION_SCENES, PresentationSession, presentationReport, presentationValue, renderPresentationScene, renderPresentationGuide, renderPresentationControls, presentationBackdrop, slideScale, SLIDE_REFERENCE,
  businessCaseTitle, ARCHITECTURE_TRADEOFFS, OPTIONS, PILOT_GATES, PILOT_THRESHOLDS } from '../src/presentation.mjs';
import { PRESENTATION_ARCHITECTURE, renderArchitectureSvg } from '../src/presentation-architecture.mjs';
import { settleProgress, presentationSettlePose, PRESENTATION_SETTLE_SECONDS, portArrival, PORT_ARRIVAL_SECONDS } from '../src/motion.mjs';
import { portfolioFigures, referenceFigures, effortEstimate, businessCase, businessBridge, breakEvenCurve, growthFigures, BUSINESS_CASE, REFERENCE_RUN, eur, percent } from '../src/presentation-figures.mjs';
import { renderEvidenceChart, renderBridgeChart, renderBreakEvenChart } from '../src/presentation-charts.mjs';

const scene = id => PRESENTATION_SCENES.find(item => item.id === id);
const shipment = (id, extra = {}) => ({ shipment: { id, mass: '1000', massUnit: 't', customs: { revision: 1, document: { name: `${id}-customs.xlsx` } } }, status: 'Ready', inputRevision: 3,
  document: { name: `${id}.pdf`, digest: `source-${id}` }, reconciliation: { status: 'Matched' }, evidence: { facts: { indirect: '0.08' }, fields: [] },
  calculation: { inputHash: `input-${id}`, exposureEUR: '100.00' }, ...extra });
const DEMO = ['SHP-026', 'SHP-031', 'SHP-034', 'SHP-040', 'SHP-041', 'SHP-042'], VERIFIED = ['SHP-026', 'SHP-031', 'SHP-034', 'SHP-040'];
// The completed guided compliance path: six demo imports, four verified, SHP-034 corrected, one current draft.
function demoShipments() {
  return DEMO.map(id => shipment(id, {
    evidence: { facts: { indirect: '0.08' }, fields: id === 'SHP-034' ? [{ name: 'indirect', value: '0.08', anchor: 'Evidence!A9:B9' }] : [],
      verification: VERIFIED.includes(id) ? { kind: 'SYNTHETIC_VERIFIER_FIXTURE' } : null },
    comparison: VERIFIED.includes(id) ? { default: { exposureEUR: '300.00' } } : null,
    ...(id === 'SHP-034' ? { document: { name: 'SHP-034-clean.xlsx', digest: 'source-SHP-034' } } : {}),
  }));
}
function businessFixture({ role = 'operator', mode = 'local' } = {}) {
  const state = { mode: 'work', workspace: 'Trade', selectedId: 'shipment-034' };
  const business = new Business({ state: () => state, render() {}, notify() {}, detail() {}, select() {} });
  business.config = { mode }; business.selected = 'SHP-034'; business.role = role;
  business.principal = { roles: ['importer-a.operator', `importer-a.${role}`] };
  business.manifest = { demo: DEMO.map(id => ({ shipment: { id }, source: `${id}.pdf`, clean: `${id}-clean.xlsx`, customs: `${id}-customs.xlsx` })) };
  business.snapshot = {
    ruleset: 'synthetic-v1', insights: { ledger: { completeTotalEUR: null } }, demo: { epoch: 0 },
    shipments: demoShipments(),
    declaration: { revision: 1, status: 'Draft', artifact: { digest: 'artifact-v1', ruleset: 'synthetic-v1', financeProposal: { fundingEUR: '100.00' },
      lines: DEMO.map(id => ({ id, inputRevision: 3, sourceHash: `source-${id}`, result: { inputHash: `input-${id}` } })) } },
  };
  business.growth.snapshot = { catalog: null, supply: [], runs: [], offers: [] };
  business.command = () => assert.fail('Guidance must not invoke a business command.');
  business.request = () => assert.fail('Guidance must not issue API requests.');
  return { business, state, gap: () => business.snapshot.shipments.find(row => row.shipment.id === 'SHP-034'), get: id => {
    state.workspace = scene(id).workspace;
    return presentationReport(scene(id), business, state, WORKSPACES);
  } };
}
const NEXT = '#context [data-presentation="next"]', GUIDE_ACTION = '#presentation-guide [data-guide-action]';

test('opening, role-based demo, results, growth, architecture and close form one stable sequence', () => {
  const ids = PRESENTATION_SCENES.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.slice(0, 5), ['title', 'opening', 'axis-value', 'axis-work', 'cast']);
  assert.deepEqual(ids.slice(5, 20), [
    'arrive', 'gap',
    'dw-01-intro', 'dw-01-video', 'dw-02-intro', 'dw-02-video', 'dw-03-intro', 'dw-03-video',
    'repair', 'customs', 'verified', 'draft', 'funding', 'sign', 'file',
  ]);
  assert.deepEqual(ids.slice(20, 21), ['results']);
  assert.deepEqual(ids.slice(21, 34), [
    'radar', 'scan', 'opportunities',
    'dw-04-intro', 'dw-04-video', 'dw-05-intro', 'dw-05-video', 'dw-06-intro', 'dw-06-video', 'dw-07-intro', 'dw-07-video',
    'offer', 'offer-approval',
  ]);
  assert.deepEqual(ids.slice(-13), [
    'two-patterns', 'mechanisms', 'ledger', 'agent-runtime', 'azure', 'azure-proof-infra', 'azure-proof-durable', 'hermes-arch', 'alternatives',
    'business-case', 'summary-value', 'decision', 'closing',
  ]);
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
      if (item.kind === 'video') {
        assert.match(html, /id="presentation-video"/);
        assert.match(html, /src="\.\/video\/0[1-7]-[a-z-]+\.mp4"/);
        assert.match(html, /data-video="toggle"/);
        assert.match(html, /data-presentation="next"/);
      }
    }
  }
  const roles = PRESENTATION_SCENES.filter(item => item.kind === 'live').map(item => item.role);
  assert.deepEqual([...new Set(roles)], ['operator', 'finance', 'declarant', 'commercial', 'finance'].filter((role, index, all) => all.indexOf(role) === index));
  assert.match(renderPresentationScene(scene('title')), /Carbon Harbor.*Tomáš Kubica/s);
  assert.match(renderPresentationScene(scene('cast')), /Mariana Silva.*Sofia Costa.*Miguel Santos.*Inês Ferreira/s);
  assert.doesNotMatch(renderPresentationScene(scene('cast')), /Reference run|Demo data:/);
  assert.match(renderPresentationScene(scene('opening')), /EUR 40m \/ year exposure/);
  assert.doesNotMatch(renderPresentationScene(scene('opening')), /Figures from your brief/);
  assert.match(renderPresentationScene(scene('axis-value')), /EUR 4-6m \/ year target.*4\.4%/s);
  assert.match(renderPresentationScene(scene('axis-work')), /Formal AI platform.*AI Digital Workers/s);
  assert.doesNotMatch(renderPresentationScene(scene('axis-work')), /POST → 403|messy/i);
  assert.match(renderPresentationScene(scene('dw-02-intro')), /@Barnacle.*Long-term memory.*Multi-channel reach/s);
  assert.match(renderPresentationScene(scene('dw-04-intro')), /@Albatross.*Growth Autopilot/is);
  assert.doesNotMatch(renderPresentationScene(scene('dw-02-intro')), /Press.*for full-screen/);
  assert.match(renderPresentationScene(scene('closing')), /Evidence into control.*Tomáš Kubica/s);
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
      return { target: [12, .17, 25], radius: 2, berth: [11, 0, 26] };
    });
    assert.equal(backdrop.id, step.id);
    assert.ok(backdrop.label);
    assert.ok([...backdrop.pose.position, ...backdrop.pose.target, backdrop.pose.zoom].every(Number.isFinite));
    const hasArrival = ['axis-value', 'summary-value'].includes(step.id);
    assert.equal(Boolean(backdrop.arrival), hasArrival);
    assert.equal(backdrop.offset, step.kind === 'live' ? .23 : hasArrival ? .25 : .32, `${step.id} 3D focus must clear the slide`);
    poses.push(JSON.stringify(backdrop.pose));
  }
  for (let index = 1; index < poses.length; index++)
    assert.notEqual(poses[index], poses[index - 1], `${PRESENTATION_SCENES[index].id} must move away from the previous shot`);
  assert.ok(new Set(poses).size >= 20);
  assert.deepEqual(source, original);
});

test('berth reveals start on the vessel, pull back continuously and hold the exact readable shot', () => {
  const dock = { target: [3, .7, 4], berth: [2, -.1, 5], radius: 2.4 };
  const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  for (const id of ['axis-value', 'summary-value']) {
    const { arrival, pose } = presentationBackdrop(scene(id), {}, () => dock);
    const start = portArrival(arrival, pose, 0);
    assert.deepEqual(start, { pose: arrival, reveal: 0, settled: false });
    assert.ok(distance(arrival.target, dock.berth) < .5);
    assert.ok(distance(arrival.position, arrival.target) < dock.radius);
    let last = start;
    for (let i = 1; i < 120; i++) {
      const frame = portArrival(arrival, pose, PORT_ARRIVAL_SECONDS * i / 120);
      assert.ok(frame.reveal >= last.reveal && frame.reveal <= 1);
      assert.ok(frame.pose.position[1] > 0 && distance(frame.pose.position, last.pose.position) < .16);
      if (i >= 80) assert.equal(frame.reveal, 1);
      last = frame;
    }
    for (const time of [PORT_ARRIVAL_SECONDS, 30]) {
      assert.deepEqual(portArrival(arrival, pose, time), { pose, reveal: 1, settled: true });
    }
  }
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
    shipment('SHP-001', { calculation: { exposureEUR: '40.00', massTonnes: '1000' }, comparison: { default: { exposureEUR: '100.00' } }, evidence: { facts: {}, verification: {} } }),
    shipment('SHP-002', { calculation: { exposureEUR: '50.00', massTonnes: '3000' }, shipment: { id: 'SHP-002', mass: '3000', massUnit: 't', customs: { revision: 2 } },
      clarification: { sourceHash: 'original' }, document: { name: 'SHP-002-clean.xlsx', digest: 'replacement' } }),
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
  const measured = renderPresentationScene(scene('results'), business);
  assert.match(measured, /Measured in this session/);
  assert.match(measured, /−EUR 60<\/text>.*−40% in total.*−60% per verified euro/s);
  assert.match(measured, /What this run delivered\./);
  assert.match(renderPresentationScene(scene('business-case'), business), /session reduction/);
  const reference = renderPresentationScene(scene('results'));
  assert.match(reference, /What the reference run delivered\./);
  assert.match(reference, /Reference run, recorded 29 Oct 2026\. Not this session/);
  assert.doesNotMatch(reference, /Measured in this session/);
  assert.match(reference, /4 of 6 imports, 89% of default-value exposure/);
  assert.match(presentationValue(scene('verified'), business), /EUR 150 on defaults, EUR 90 with current evidence/);
  assert.match(presentationValue(scene('customs'), business), /1 matched automatically, 1 after a reviewed decision: 2 of 2 reconciled/);
  assert.match(presentationValue(scene('arrive'), business), /Estimated manual entry saved.*time model/);
  assert.match(measured, /Time model, not a measurement/);
  assert.match(renderPresentationScene(scene('business-case'), business), /Cash-positive in the first declaration cycle, if 20% of exposure is verified\..*Feb[–-]Sep 2027/s);
  assert.doesNotMatch(renderPresentationScene(scene('business-case'), business), /[Pp]ayback/);
  assert.match(renderPresentationScene(scene('decision')), /Approve up to EUR 200k \(estimate\), proposed as the first tranche of the EUR 650k build\. Sponsor: CFO office\./);
  assert.equal(ARCHITECTURE_TRADEOFFS.length, 6);
  const altHtml = renderPresentationScene(scene('alternatives'));
  for (const term of ['Azure SQL append-only Ledger', 'Microsoft Fabric', 'Foundry Agent Service', 'MCP / A2A', 'gpt-6-luna', 'OpenTelemetry', 'ACA Sandboxes']) {
    assert.ok(altHtml.includes(term), `alternatives slide must name ${term}`);
  }
});

test('a live results chart compares only calculated imports and uses their normalized tonnes', () => {
  const { business } = businessFixture();
  const kg = shipment('SHP-001', { shipment: { id: 'SHP-001', mass: '2500', massUnit: 'kg' },
    calculation: { massTonnes: '2.5', exposureEUR: '125.00' }, evidence: { verification: {} },
    comparison: { default: { exposureEUR: '100.00' } } });
  const pending = shipment('SHP-002', { status: 'CalculationQueued', calculation: null });
  business.snapshot = { shipments: [kg, pending] };
  const html = renderPresentationScene(scene('results'), business);
  assert.match(html, /Results so far\./); assert.match(html, /Calculated imports: 1 of 2/);
  assert.match(html, /Same 1 import, 2\.5 t/);
  assert.match(business.savingsPanel(), /EUR 25 more.*25% higher/s);
  assert.match(presentationValue(scene('verified'), business), /EUR 25 more/);
  const downside = renderPresentationScene(scene('business-case'), business);
  assert.match(downside, /EUR 2\.0m additional certificate cost/);
  assert.match(downside, /No break-even at this rate/);
  assert.doesNotMatch(downside, /-25% lower|Verified supplier data earns the saving/);
  kg.calculation.exposureEUR = '100.00';
  assert.match(business.savingsPanel(), /No change/);
  business.snapshot = { shipments: [pending] };
  assert.match(business.savingsPanel(), /Difference<\/span><strong>Unknown/);
  assert.match(renderPresentationScene(scene('results'), business), /Reference run, recorded .*Not this session/);
});

test('a different filename is not a resolved exception, and a pending customs match is not an approval', () => {
  const { business } = businessFixture();
  const item = shipment('SHP-001', { status: 'CalculationQueued', reconciliation: null,
    document: { name: 'original-delivery.xlsx', digest: 'v1' } });
  item.shipment.customs.revision = 2;
  business.snapshot = { shipments: [item] };
  assert.equal(portfolioFigures(business.snapshot).resolved, 1, 'Only the customs revision was reviewed');
  assert.match(presentationValue(scene('customs'), business), /^0 matched automatically, 0 after/);
  item.clarification = { sourceHash: 'v1' };
  assert.equal(portfolioFigures(business.snapshot).resolved, 1);
  item.document.digest = 'v2'; item.evidence = null;
  assert.equal(portfolioFigures(business.snapshot).resolved, 1);
  item.evidence = { facts: {} };
  assert.equal(portfolioFigures(business.snapshot).resolved, 2);
});

test('reference run and business-case figures are computed from recorded calculations and stated assumptions', async () => {
  const reference = referenceFigures();
  assert.equal(reference.reference, true);
  assert.deepEqual([reference.imports, reference.verified, reference.calculated, reference.tonnes], [6, 4, 6, 40_400]);
  for (const row of REFERENCE_RUN.imports.filter(item => !item.verified)) assert.equal(row.achievedEUR, row.defaultEUR, `${row.id} stays on default values`);
  assert.ok(Math.abs(reference.baselineEUR - 2_780_643.20) < .005 && Math.abs(reference.achievedEUR - 1_262_214.01) < .005);
  assert.deepEqual([eur(reference.baselineEUR, 2), eur(reference.achievedEUR, 2), eur(reference.savingEUR, 2)], ['EUR 2.78m', 'EUR 1.26m', 'EUR 1.52m']);
  assert.equal(percent(reference.savingShare), '55%');
  assert.equal(BUSINESS_CASE.referenceReduction, reference.unitReduction, 'The reference reduction is derived, not typed.');
  assert.equal(percent(reference.unitReduction), '61%');
  const verification = await readFile(new URL('../../../docs/cbam/verification.md', import.meta.url), 'utf8');
  assert.ok(verification.includes(`${eur(reference.baselineEUR, 2)} on default values to ${eur(reference.achievedEUR, 2)}`), 'Matches the recorded local run.');
  const plan = businessCase(), exposure = BUSINESS_CASE.annualDefaultExposureEUR;
  const run = BUSINESS_CASE.runEUR.platform + BUSINESS_CASE.runEUR.operations + BUSINESS_CASE.runEUR.verification;
  assert.equal(plan.year1Cost, BUSINESS_CASE.oneOffEUR + run);
  assert.equal(eur(plan.year1Cost, 2), 'EUR 1.08m');
  assert.equal(plan.year1SavingsEUR, exposure * BUSINESS_CASE.coverage.year1 * plan.reduction);
  assert.equal(eur(plan.year1SavingsEUR), 'EUR 4.9m');
  assert.equal(plan.stressSavingsEUR, exposure * BUSINESS_CASE.coverage.stress * plan.reduction);
  assert.equal(plan.stressNetEUR, plan.stressSavingsEUR - plan.year1Cost);
  assert.deepEqual([eur(plan.stressSavingsEUR, 2), eur(plan.stressNetEUR), eur(plan.firstCycleNetEUR), eur(plan.year2NetEUR)], ['EUR 1.23m', 'EUR 145k', 'EUR 3.8m', 'EUR 9.4m']);
  assert.ok(Math.abs(exposure * plan.breakEvenCoverage * plan.reduction - plan.year1Cost) < 1e-6, 'Savings at break-even equal the first-cycle cost.');
  assert.equal(percent(plan.breakEvenCoverage, 1), '4.4%');
  assert.ok(plan.breakEvenCoverage < BUSINESS_CASE.coverage.stress && BUSINESS_CASE.coverage.stress < plan.coverage);
  assert.deepEqual(plan.briefSavingEUR, BUSINESS_CASE.briefRange.map(share => share * exposure));
  assert.ok(plan.coverageForBrief.every((coverage, index) => Math.abs(exposure * coverage * plan.reduction - plan.briefSavingEUR[index]) < 1e-6));
  assert.deepEqual(businessBridge(plan).map(step => [step.id, step.valueEUR, step.basis]),
    [['exposure', exposure, 'brief'], ['verified', exposure * plan.coverage, 'assumption'], ['saving', plan.year1SavingsEUR, 'reference']]);
  const curve = breakEvenCurve(plan);
  assert.equal(curve.costEUR, plan.year1Cost);
  assert.equal(curve.stress.netEUR, curve.stress.savingsEUR - plan.year1Cost);
  assert.ok(Math.abs(curve.stress.netEUR - plan.stressNetEUR) < 1e-6 && Math.abs(curve.plan.netEUR - plan.firstCycleNetEUR) < 1e-6);
  assert.equal(businessCase(0).breakEvenCoverage, null);
  assert.ok(BUSINESS_CASE.pilotInOneOff && BUSINESS_CASE.pilotCapEUR < BUSINESS_CASE.oneOffEUR, 'The pilot is the first tranche of the build.');
  assert.equal(plan.verificationNetEUR, plan.year1SavingsEUR - BUSINESS_CASE.runEUR.verification, 'Verified data earns the saving in any option.');
  assert.equal(plan.platformFirstCycleEUR, BUSINESS_CASE.oneOffEUR + BUSINESS_CASE.runEUR.platform + BUSINESS_CASE.runEUR.operations);
  assert.equal(plan.platformRunEUR, BUSINESS_CASE.runEUR.platform + BUSINESS_CASE.runEUR.operations);
  assert.deepEqual([eur(plan.verificationNetEUR), eur(plan.platformFirstCycleEUR)], ['EUR 4.7m', 'EUR 830k']);
});

test('the business-case claim follows the computed first-cycle result', () => {
  assert.equal(businessCaseTitle(businessCase()), 'Cash-positive in the first declaration cycle, if 20% of exposure is verified.');
  for (const reduction of [.1, 0, -.2]) {
    const plan = businessCase(reduction);
    assert.equal(plan.cashPositiveInFirstCycle, false, `${reduction} cannot pay for the first cycle`);
    assert.equal(businessCaseTitle(plan), 'Not cash-positive in the first declaration cycle at this reduction.');
  }
  assert.doesNotMatch(scene('business-case').title, /cash-positive/i, 'The scene picker never states an unconditional result.');
  const { business } = businessFixture();
  business.snapshot = { shipments: [shipment('SHP-001', { calculation: { exposureEUR: '90.00' }, comparison: { default: { exposureEUR: '100.00' } },
    evidence: { facts: {}, verification: {} } })] };
  const weak = renderPresentationScene(scene('business-case'), business);
  assert.match(weak, /<h1[^>]*>Not cash-positive in the first declaration cycle at this reduction\.<\/h1>/);
  assert.match(weak, /−10% per verified euro, 1 import\./);
  assert.doesNotMatch(weak, /<h1[^>]*>Cash-positive/);
  assert.match(renderPresentationScene(scene('business-case')), /<h1[^>]*>Cash-positive in the first declaration cycle, if 20% of exposure is verified\.<\/h1>/);
});

test('decision charts draw computed figures inside their canvas and label reference data', () => {
  const inside = svg => {
    const [, width, height] = svg.match(/viewBox="0 0 (\d+) (\d+)"/).map(Number);
    for (const [, tag, attributes] of svg.matchAll(/<(rect|text|line|circle)\b([^>]*)>/g)) {
      const value = name => Number(attributes.match(new RegExp(`\\b${name}="(-?[\\d.]+)"`))?.[1] ?? 0);
      const xs = tag === 'line' ? [value('x1'), value('x2')] : tag === 'circle' ? [value('cx')] : [value('x'), value('x') + value('width')];
      const ys = tag === 'line' ? [value('y1'), value('y2')] : tag === 'circle' ? [value('cy')] : [value('y'), value('y') + value('height')];
      assert.ok(xs.every(x => x >= 0 && x <= width) && ys.every(y => y >= 0 && y <= height), `${tag} ${attributes} outside ${width}x${height}`);
    }
  };
  const reference = referenceFigures(), plan = businessCase();
  const evidence = renderEvidenceChart(reference);
  assert.match(evidence, /Reference run, recorded 29 Oct 2026\. Not this session/);
  assert.match(evidence, />EUR 2\.78m<.*>EUR 1\.26m</s);
  assert.match(evidence, />−EUR 1\.52m<.*>−55% in total<.*>−61% per verified euro</s);
  assert.equal((evidence.match(/>EUR 303k</g) ?? []).length, 2, 'Imports without reports are identical in both bars.');
  assert.match(evidence, /4 imports with verifier reports.*Same 4, verified actual emissions.*2 without reports: unchanged/s);
  const bridge = renderBridgeChart(plan, reference);
  assert.match(bridge, />EUR 40\.0m<.*× 20% of it verified in year 1.*>EUR 8\.0m<.*× 61% lower per verified euro.*>EUR 4\.9m a year</s);
  assert.match(bridge, /= 12\.3% of exposure \(brief: 10%-15%, the band\)/);
  assert.match(bridge, /data-basis="brief"> · Brief.*data-basis="assumption"> · Assumption.*data-basis="reference"> · Reference run/s);
  assert.match(bridge, /Synthetic result:.*−61% per verified euro, 4 imports, reference run\..*To validate:.*same reduction on your suppliers/s);
  const breakEven = renderBreakEvenChart(plan);
  for (const part of [/>Cost EUR 1\.08m</, />4\.4%</, />break-even</, />5% verified: net only EUR 145k</, />20% \(plan\): net EUR 3\.8m</]) assert.match(breakEven, part);
  assert.match(breakEven, /Cost: build EUR 650k \+ one year&#39;s run EUR 430k/);
  for (const svg of [evidence, bridge, breakEven]) inside(svg);
  const loss = renderBreakEvenChart(businessCase(0));
  assert.match(loss, /No break-even: no reduction/);
  inside(loss);
  const higher = renderEvidenceChart({ ...reference, reference: false, achievedEUR: 3e6, savingEUR: reference.baselineEUR - 3e6, savingShare: (reference.baselineEUR - 3e6) / reference.baselineEUR });
  assert.match(higher, /Measured in this session/);
  assert.match(higher, />\+EUR 219k</, 'A higher verified exposure is shown as higher, never as a saving.');
  const business = renderPresentationScene(scene('business-case'));
  assert.ok(business.indexOf('data-chart="bridge"') < business.indexOf('data-chart="break-even"'));
  assert.match(business, /EUR 4\.9m gross · EUR 3\.8m net/);
  assert.match(business, /EUR 650k build · EUR 200k pilot cap/);
  assert.match(business, /EUR 6\.04m pipeline · EUR 880k margin\*/);
});

test('the demo intro introduces the four roles and two Teams autopilots cleanly', () => {
  const { business } = businessFixture();
  for (const html of [renderPresentationScene(scene('cast')), renderPresentationScene(scene('cast'), business)]) {
    assert.match(html, /One year of CBAM, live\./);
    assert.match(html, /Mariana Silva.*Sofia Costa.*Miguel Santos.*Inês Ferreira/s);
    assert.match(html, /@Barnacle.*@Albatross/s);
    assert.doesNotMatch(html, /data-reference="true"|Demo data:/);
  }
});

test('business close summarizes defensible economics, dual-pattern AI, and de-risked path', () => {
  const html = renderPresentationScene(scene('summary-value'));
  assert.match(html, /Defensible economics.*Dual-pattern AI.*De-risked path/s);
  assert.match(html, /4\.4% verified/);
  assert.match(html, /EUR 200k gated pilot cap/);
});

test('the pilot ends in hard gates with a baseline, proposed threshold, owner, week and consequence', () => {
  assert.equal(PILOT_GATES.length, 5);
  const metrics = PILOT_GATES.map(gate => gate.metric).join(' / ');
  for (const topic of [/extraction/i, /effort.*exceptions/i, /coverage/i, /control tests/i, /unit cost/i]) assert.match(metrics, topic);
  for (const gate of PILOT_GATES) {
    assert.ok(Number.isInteger(gate.week) && gate.week >= 1 && gate.week <= 12);
    for (const field of ['metric', 'baseline', 'threshold', 'owner', 'missed']) assert.ok(gate[field]?.length > 3, `${gate.metric} needs ${field}`);
  }
  const owners = PILOT_GATES.map(gate => gate.owner).join(' / ');
  for (const owner of [/Procurement, supplier onboarding/, /Compliance and legal counsel/, /Operations lead/]) assert.match(owners, owner);
  assert.ok(PILOT_THRESHOLDS.coverage > businessCase().breakEvenCoverage, 'The coverage gate sits above break-even.');
  const html = renderPresentationScene(scene('decision'));
  assert.match(html, /<th scope="col">Proposed threshold<\/th>.*<th scope="col">If missed<\/th>/s);
  assert.equal((html.match(/<tr><td>\d+<\/td>/g) ?? []).length, 5);
  assert.match(html, /≥10% of default-value exposure \(break-even 4\.4%\)/);
  assert.match(scene('decision').note, /part of the EUR 650k one-off build rather than an additional cost/);
  for (const gate of PILOT_GATES) assert.ok(scene('decision').note.includes(`baseline is ${gate.baseline}`));
});

test('copy and notes avoid absolute or unsupported claims', () => {
  const copy = PRESENTATION_SCENES.flatMap(item => [item.title, item.lead, item.cue, item.note]).filter(Boolean)
    .concat(PRESENTATION_SCENES.filter(item => item.kind !== 'live' && !item.technical).map(item => renderPresentationScene(item).replace(/<[^>]+>/g, ' ')));
  const banned = [/only our/i, /cannot prove/i, /\bWe can\./, /[Pp]ayback/, /cost stays?\b/i, /effort and the default-value cost stay/i,
    /unlocks new revenue/i, /new revenue, from/i, /usually (lose|cost)/i, /every cost/i, /Stop when one fails/, /costs money if/, /guarantee[sd]? (a )?saving/i, /One also grows/i, /it becomes a sales asset/i];
  for (const text of copy) for (const pattern of banned) assert.doesNotMatch(text, pattern);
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
  assert.match(PRESENTATION_ARCHITECTURE['two-patterns'].boundary, /Workers never write ledger state/);
  assert.match(PRESENTATION_ARCHITECTURE.ledger.boundary, /not signatures.*unlocked/);
  assert.match(PRESENTATION_ARCHITECTURE['agent-runtime'].boundary, /not exactly-once.*single-region/i);
  assert.match(PRESENTATION_ARCHITECTURE.azure.boundary, /API: 0-1.*Business: 0-1.*Execution: 0-2/);
  const agent = PRESENTATION_ARCHITECTURE['agent-runtime'];
  assert.match(agent.nodes.find(node => node.id === 'runner').title, /Orchestration/);
  assert.ok(agent.edges.some(edge => edge.from === 'results' && edge.to === 'runner' && edge.dashed));
  assert.ok(!agent.edges.some(edge => edge.from === 'unknown'));
  assert.match(agent.benefits.flat().join(' '), /known 429 retries/);
  const rebuild = PRESENTATION_ARCHITECTURE.ledger.edges.filter(edge => edge.dashed);
  assert.equal(rebuild.length, 1);
  assert.equal(rebuild[0].from, 'events');
  assert.equal(rebuild[0].to, 'state');
  assert.match(rebuild[0].label, /rebuild only/);
  assert.match(scene('ledger').note, /37368/);
});

test('technical narrative leads with principles and keeps Azure products at the end', () => {
  const technical = PRESENTATION_SCENES.filter(item => item.technical);
  assert.equal(technical.length, 9);
  assert.deepEqual(technical.map(item => item.id), ['two-patterns', 'mechanisms', 'ledger', 'agent-runtime', 'azure', 'azure-proof-infra', 'azure-proof-durable', 'hermes-arch', 'alternatives']);
  for (const item of technical) {
    const graph = PRESENTATION_ARCHITECTURE[item.id];
    if (!graph) {
      assert.ok(['alternatives', 'azure-proof-infra', 'azure-proof-durable'].includes(item.id));
      assert.ok(['table', 'proof'].includes(item.layout));
      continue;
    }
    const visible = [item.section, item.title, item.lead, ...graph.nodes.map(node => node.title),
      ...graph.edges.map(edge => edge.label), ...(graph.hideBenefits ? [] : graph.benefits.flat()),
      ...(graph.hideCaption ? [] : [graph.boundary]),
      ...(graph.groups ?? []).map(group => group.label)].join(' ');
    assert.ok(visible.split(/\s+/).filter(Boolean).length <= 64, `${item.id} must stay a spacious speaker-led slide.`);
    assert.ok(graph.nodes.length >= 4 && graph.nodes.length <= 6);
    assert.ok(graph.nodes.every(node => graph.edges.some(edge => edge.from === node.id || edge.to === node.id)),
      `${item.id} has an unexplained disconnected component.`);
    if (!['azure', 'hermes-arch'].includes(item.id))
      assert.doesNotMatch(visible, /Azure|Foundry|Container Apps|Service Bus|Document Intelligence/);
  }
  assert.doesNotMatch(renderPresentationScene(scene('two-patterns')), /Workers never write ledger state|architecture-benefits|messy/i);
  assert.doesNotMatch(renderPresentationScene(scene('ledger')), /Hashes, not signatures/);
  assert.doesNotMatch(renderPresentationScene(scene('agent-runtime')), /Not exactly-once/);
  assert.match(renderPresentationScene(scene('azure-proof-infra')), /01-resources\.jpg.*02-scale-to-zero\.jpg.*03-ledger-audit\.jpg.*04-durable-orchestrations\.jpg/s);
  assert.match(renderPresentationScene(scene('azure-proof-durable')), /05-durable-timeline\.jpg.*06-appinsights-agents\.jpg/s);
  assert.match(renderPresentationScene(scene('hermes-arch')), /Gateway Bridge.*Service Bus.*Hermes Sandbox/s);
  assert.match(scene('agent-runtime').note, /nondeterministic.*different from idempotency/i);
  assert.match(scene('agent-runtime').note, /at-least-once.*OutcomeUnknown.*must not blindly/i);
  assert.match(scene('agent-runtime').note, /not proof of uninterrupted/i);
  assert.match(scene('ledger').note, /not personal signatures.*unlocked/i);
  assert.match(scene('azure').note, /do not deploy a Durable Functions Function App/i);
  assert.match(scene('alternatives').note, /Fabric.*Foundry Agent Service.*MCP.*ACA Sandboxes/s);
});


test('the next person is handed over, never silently switched by navigation', () => {
  const { business, get } = businessFixture({ role: 'operator' });
  const result = get('funding');
  assert.equal(result.status, 'handoff');
  assert.match(result.label, /Sofia Costa/);
  assert.equal(result.click, 'Switch to Sofia');
  assert.equal(result.target, '#presentation-guide [data-business="role-finance"]');
  const html = renderPresentationGuide(scene('funding'), result, business);
  assert.match(html, /Hand over to Sofia Costa/);
  assert.match(html, /data-business="role-finance"/);
  assert.match(html, /Click <strong>Switch to Sofia<\/strong>/);
  business.role = 'finance';
  assert.equal(get('funding').status, 'attention');
  assert.match(get('funding').target, /data-business="finance"/);
  assert.equal(get('funding').click, 'Approve funding / finance');
  const azure = businessFixture({ role: 'operator', mode: 'azure' });
  assert.equal(azure.get('funding').status, 'attention');
  assert.match(azure.get('funding').label, /Finance role required/);
  assert.doesNotMatch(renderPresentationGuide(scene('funding'), azure.get('funding'), azure.business), /data-business="role-/);
});

test('every live state names the real control to click and completed steps point at Next scene', () => {
  const { business, get } = businessFixture(), before = structuredClone(business.snapshot);
  for (const id of ['gap', 'repair', 'customs', 'verified', 'draft']) {
    const result = get(id);
    assert.equal(result.status, 'recorded', id);
    assert.equal(result.target, NEXT, id);
    assert.equal(result.click, 'Next scene', id);
  }
  assert.match(get('gap').text, /already has its corrected source/);
  assert.deepEqual(business.snapshot, before, 'Guidance never changes recorded state.');
  const gap = business.snapshot.shipments.find(row => row.shipment.id === 'SHP-034');
  Object.assign(gap, { status: 'NeedsReview', evidence: null, calculation: null, reconciliation: null,
    document: { name: 'SHP-034.pdf', digest: 'source-SHP-034' }, exception: { code: 'MISSING_FIELD', message: 'Missing critical field indirect.' } });
  assert.equal(get('gap').status, 'attention');
  assert.match(get('gap').text, /Missing critical field indirect/);
  assert.equal(get('gap').target, '#workspace [data-business="clarify"]');
  assert.equal(get('gap').click, 'Request missing value from supplier');
  gap.clarification = { at: '2026-10-30T07:00:00.000Z' };
  assert.equal(get('gap').status, 'recorded');
  assert.equal(get('repair').status, 'attention');
  assert.equal(get('repair').target, '#workspace [data-business="upload-prepared"]');
  assert.equal(get('repair').click, 'Upload corrected file (prepared: SHP-034-clean.xlsx)');
  gap.status = 'EvidenceQueued';
  assert.equal(get('repair').status, 'pending');
  assert.equal(get('repair').target, null);
  assert.match(get('repair').text, /Nothing to click yet/);
  business.snapshot.shipments = [];
  assert.equal(get('arrive').target, '#workspace [data-business="seed"]');
  assert.equal(get('arrive').click, 'Load the six demo imports');
  assert.equal(get('gap').target, GUIDE_ACTION);
  assert.deepEqual(get('gap').action, { label: 'Load the six demo imports', business: 'seed', id: '' });
  business.snapshot.shipments = demoShipments();
  Object.assign(business.snapshot.shipments.at(-1), { status: 'CalculationQueued', document: null, evidence: null, calculation: null });
  assert.deepEqual(get('arrive').action, { label: 'Load the remaining demo imports', business: 'seed', id: '' },
    'An interrupted load resumes instead of waiting forever.');
  assert.match(get('arrive').text, /Only 5 of 6 demo imports are fully loaded/);
});

test('a prepared result is offered only when the backend reports a failure or timeout', () => {
  const { business, get, gap } = businessFixture();
  const offered = () => ['arrive', 'gap', 'repair', 'customs', 'verified', 'draft', 'funding', 'sign', 'file']
    .map(id => get(id)).filter(result => result.fallback || /prepared-result|prepared$/.test(result.action?.business ?? ''));
  Object.assign(gap(), { status: 'EvidenceQueued', evidence: null, calculation: null, reconciliation: null });
  assert.deepEqual(offered(), [], 'Pending processing alone never offers a fallback.');
  assert.equal(get('repair').status, 'pending');
  gap().demoFallback = { stage: 'extraction', reason: 'timeout', waitedSeconds: 64, limitSeconds: 60, label: 'Complete with prepared result' };
  const result = get('repair');
  assert.equal(result.fallback, true);
  assert.equal(result.target, GUIDE_ACTION);
  assert.deepEqual(result.action, { label: 'Complete with prepared result', business: 'prepared-result', id: 'SHP-034' });
  assert.match(result.text, /AI extraction for SHP-034 did not finish within 60 s/);
  assert.match(result.text, /recorded through the same process and marked in the trace/);
  const html = renderPresentationGuide(scene('repair'), result, business);
  assert.match(html, /class="primary fallback" data-business="prepared-result" data-business-id="SHP-034" data-guide-action/);
  assert.match(html, /data-fallback="true"/);
  assert.equal(get('draft').action.business, 'prepared-result', 'A later step offers the earlier fallback instead of a dead end.');
  const declaration = businessFixture({ role: 'declarant' });
  Object.assign(declaration.business.snapshot.declaration, { status: 'Dispatching', finance: { digest: 'artifact-v1' }, approval: { digest: 'artifact-v1' } });
  assert.equal(declaration.get('file').status, 'pending');
  declaration.business.snapshot.declaration.demoFallback = { stage: 'filing', reason: 'timeout', limitSeconds: 30 };
  assert.deepEqual(declaration.get('file').action, { label: 'Complete with prepared result', business: 'filing-prepared', id: '' });
  assert.match(declaration.get('file').text, /The filing receipt did not finish within 30 s/);
});

test('a skipped step is completed from the guide through the same command, with the right person', () => {
  const { business, get } = businessFixture({ role: 'operator' });
  for (const id of ['SHP-026', 'SHP-031']) business.snapshot.shipments.find(row => row.shipment.id === id).evidence.verification = null;
  const draft = get('draft');
  assert.equal(draft.target, GUIDE_ACTION);
  assert.deepEqual(draft.action, { label: 'Attach 2 received reports', business: 'verify-received', id: '' });
  assert.match(draft.text, /skipped earlier/);
  const customs = businessFixture();
  customs.gap().reconciliation = { status: 'Exception' };
  assert.deepEqual(customs.get('draft').action, { label: 'Review customs correction', business: 'customs', id: 'SHP-034' });
  customs.business.dialogKind = 'customs';
  assert.equal(customs.get('draft').target, '#detail [data-business="save-customs"]');
  assert.equal(customs.get('draft').click, 'Record reviewed correction');
  const sign = businessFixture({ role: 'declarant' });
  assert.deepEqual(sign.get('sign').action, { label: 'Switch to Sofia', business: 'role-finance', id: '' });
  sign.business.role = 'finance';
  assert.deepEqual(sign.get('sign').action, { label: 'Approve funding / finance', business: 'finance', id: '' });
  sign.business.snapshot.declaration.finance = { digest: 'artifact-v1' };
  assert.equal(sign.get('sign').status, 'handoff', 'After the catch-up the scene hands back to its own person.');
  sign.business.declarationReview = () => ({ artifact: null, stale: false });
  assert.deepEqual(sign.get('funding').action, { label: 'Prepare annual draft', business: 'prepare', id: '' });
});

test('verified-data step targets the received reports and reports the saving once attached', () => {
  const { business, get } = businessFixture();
  for (const row of business.snapshot.shipments) { row.evidence.verification = null; row.comparison = null; }
  assert.equal(get('verified').status, 'attention');
  assert.match(get('verified').target, /verify-received/);
  assert.equal(get('verified').click, 'Attach 4 received reports');
  for (const row of business.snapshot.shipments.filter(row => VERIFIED.includes(row.shipment.id))) {
    row.evidence.verification = {}; row.comparison = { default: { exposureEUR: '300.00' } };
  }
  assert.equal(get('verified').status, 'recorded');
  assert.match(get('verified').text, /EUR 1k on default values, EUR 600 verified/);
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
  assert.equal(get('file').click, 'File to mock registry');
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
  assert.equal(get('file').action.label, 'Prepare replacement draft');
  assert.equal(get('sign').status, 'attention');
});

test('growth guidance uses only the radar read-back and never starts a scan by itself', () => {
  const { business, get } = businessFixture({ role: 'commercial' });
  business.growth.snapshot = null;
  assert.equal(get('radar').label, 'Loading');
  business.growth.snapshot = { catalog: null, supply: [], runs: [], offers: [] };
  assert.match(get('radar').target, /growth-seed/);
  assert.equal(get('radar').click, 'Load market signals');
  business.growth.snapshot.catalog = { signals: [{}, {}], revision: 1 };
  assert.match(get('radar').target, /growth-scan/);
  const run = { id: 'r1', status: 'Scanning', turns: 2, toolCalls: 9, progress: { toolCalls: 9 }, artifact: null };
  business.growth.snapshot.runs = [run];
  assert.equal(get('radar').status, 'recorded');
  assert.equal(get('scan').status, 'pending');
  assert.match(get('scan').text, /9 tool calls/);
  assert.equal(get('opportunities').status, 'pending');
  run.demoFallback = { stage: 'scan', reason: 'timeout', limitSeconds: 150 };
  assert.deepEqual(get('scan').action, { label: 'Complete with prepared result', business: 'growth-prepared', id: 'r1' });
  assert.match(get('scan').text, /The AI opportunity scan did not finish within 150 s/);
  delete run.demoFallback;
  Object.assign(run, { status: 'Concluded', artifact: { opportunities: [{ id: 'OPP-1' }], declined: [{}], needsFacts: [{}], totals: { revenueEUR: '10.00', marginEUR: '2.00' } } });
  assert.equal(get('opportunities').status, 'recorded');
  assert.equal(get('offer').target, '#workspace [data-business="growth-offer"][data-business-id="r1:OPP-1"]');
  business.growth.snapshot.offers = [{ id: 'OFR-1', status: 'Draft', customer: 'Demo X', tonnes: '10', pricePerTonneEUR: '1.00', totalEUR: '10.00', internal: { marginEUR: '2.00' } }];
  assert.match(get('offer').target, /growth-submit/);
  business.role = 'finance';
  assert.deepEqual(get('offer-approval').action, { label: 'Switch to Inês', business: 'role-commercial', id: '' });
  business.role = 'commercial';
  business.growth.snapshot.offers[0].status = 'Submitted';
  assert.equal(get('offer-approval').status, 'handoff');
  business.role = 'finance';
  assert.match(get('offer-approval').target, /growth-approve/);
  business.growth.snapshot.offers[0].status = 'Approved';
  assert.equal(get('offer-approval').status, 'recorded');
  assert.match(get('offer-approval').text, /approved\. Ready to send\./);
});

test('in-flight actions and actual errors stay visible, without click-based completion', () => {
  const { business, get } = businessFixture();
  business.busy = true;
  assert.equal(get('gap').status, 'pending');
  business.busy = false; business.feedback = { kind: 'error', title: 'The data changed a moment ago', message: 'STALE_REVISION: Read-back unavailable; do not retry blindly.', hint: 'Click Refresh recorded state, then repeat the step.' };
  assert.equal(get('gap').status, 'attention');
  assert.match(get('gap').text, /Read-back unavailable/);
  assert.equal(get('gap').label, 'The data changed a moment ago');
  assert.equal(get('gap').target, '#business-feedback [data-business="refresh"]');
  assert.equal(get('gap').click, 'Refresh recorded state');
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
  session.step(1); assert.equal(session.scene.id, 'opening');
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
  session.go('closing'); session.step(1);
  assert.equal(session.scene.id, 'closing');
});

test('guide escapes backend text, offers explicit skips and a fresh start on the demo intro', () => {
  const { business, get } = businessFixture();
  business.feedback = { kind: 'error', message: '<img src=x onerror=alert(1)>' };
  const result = get('gap'), html = renderPresentationGuide(scene('gap'), result, business);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /Local demo people/);
  assert.doesNotMatch(html, /download/, 'Present mode never sends the presenter to hunt for a real file.');
  const controls = renderPresentationControls({ scene: scene('gap'), skipped: new Set(['arrive']) }, result, true);
  assert.match(controls, /1 skipped/);
  assert.match(controls, /data-presentation="skip" disabled/);
  assert.doesNotMatch(controls, /data-business=|data-presentation="next"/);
  const handoff = renderPresentationControls({ scene: scene('funding'), skipped: new Set() }, { status: 'handoff' });
  assert.match(handoff, /data-presentation="skip"/);
  const cast = { scene: scene('cast'), skipped: new Set() }, narrative = presentationReport(scene('cast'), business, {}, WORKSPACES);
  assert.match(renderPresentationControls(cast, narrative, false, {}, { reset: true }), /data-presentation="reset"[^>]*>Start fresh demo/);
  assert.doesNotMatch(renderPresentationControls(cast, narrative, false, {}, {}), /data-presentation="reset"/);
  assert.doesNotMatch(renderPresentationControls({ scene: scene('arrive'), skipped: new Set() }, get('arrive'), false, {}, { reset: true }), /data-presentation="reset"/);
  assert.doesNotMatch(renderPresentationScene(scene('cast'), business), /Demo data:/);
  assert.match(renderPresentationControls({ scene: scene('arrive'), skipped: new Set() }, get('arrive'), false, {}, { walkthrough: true, hasBackend: true }), /Mode: Walkthrough/);
  business.dialogKind = 'reset';
  assert.equal(get('arrive').target, '#detail [data-business="demo-reset-confirm"]');
});
