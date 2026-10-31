import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { STACK, EVIDENCE_COLOURS, RADAR_COLOURS, evidenceStatus, stackHeight, stackBlocks, blockSegments, evidenceStacks, portTotals, portTag,
  transitionProgress, scanEvents, toolStatus, declineTag, needsTag, radarBeacons, separateMarkers, newEvents, enqueueTouches, coveredShare,
  STORY_TIMING, EVIDENCE_SCENES } from '../src/story-data.mjs';
import { EvidenceLayer } from '../src/evidence-volumes.mjs';
import { RadarLayer } from '../src/radar-choreography.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');

// Read-back shaped rows (apps/cbam-backend domain.fold): only the fields the layer reads.
const row = (id, destination, { exposure = null, defaultEUR = null, verified = false, exception = null, status = 'Ready', document = true } = {}) => ({
  shipment: { id, destination }, status, exception, document: document ? { name: `${id}.pdf` } : undefined,
  calculation: exposure == null ? null : { exposureEUR: String(exposure), route: verified ? 'actual' : 'default' },
  comparison: verified ? { default: { exposureEUR: String(defaultEUR) }, actual: { exposureEUR: String(exposure) } } : null,
  evidence: verified ? { verification: { kind: 'SYNTHETIC_VERIFIER_FIXTURE' } } : {},
});
const arrive = { shipments: [
  row('SHP-026', 'PT', { exposure: 569736 }), row('SHP-031', 'ES', { exposure: 939086.4 }),
  row('SHP-034', 'PT', { status: 'NeedsReview', exception: { code: 'MISSING_FIELD' } }),
  row('SHP-040', 'ES', { exposure: 242712 }), row('SHP-041', 'PT', { exposure: 134875.2 }), row('SHP-042', 'ES', { exposure: 167668.8 }),
] };
const verified = { shipments: [
  row('SHP-026', 'PT', { exposure: 245736, defaultEUR: 569736, verified: true }), row('SHP-031', 'ES', { exposure: 375263.07, defaultEUR: 939086.4, verified: true }),
  row('SHP-034', 'PT', { exposure: 256758.94, defaultEUR: 726564.8, verified: true }), row('SHP-040', 'ES', { exposure: 81912, defaultEUR: 242712, verified: true }),
  row('SHP-041', 'PT', { exposure: 134875.2 }), row('SHP-042', 'ES', { exposure: 167668.8 }),
] };

test('exposure maps to stack height linearly (length encoding) in countable EUR 100k blocks; unknown has no height', () => {
  assert.equal(STACK.blockEUR, 100_000);
  for (const value of [null, undefined, '', 'x', 0, -5]) assert.equal(stackHeight(value), 0);
  const values = [1, 81912, 100000, 134875.2, 569736, 939086.4, 2.78e6];
  for (let i = 1; i < values.length; i++) assert.ok(stackHeight(values[i]) > stackHeight(values[i - 1]), 'strictly monotonic');
  // Constant footprint: doubling the euros doubles the height, so a 55% lower bill is a 55% shorter stack.
  assert.ok(Math.abs(stackHeight(1.2e6) / stackHeight(6e5) - 2) < 1e-12);
  assert.ok(Math.abs(stackHeight('245736.00') - 2.45736 * STACK.blockHeight) < 1e-12);
  assert.deepEqual(stackBlocks(300000), { units: 3, whole: 3, fraction: 0 });
  const blocks = stackBlocks(939086.4);
  assert.equal(blocks.whole, 9); assert.ok(Math.abs(blocks.fraction - .390864) < 1e-9);
  const segments = blockSegments(939086.4);
  assert.equal(segments.length, 10);
  assert.ok(segments.slice(0, 9).every((segment, index) => segment.bottom === index * STACK.blockHeight && segment.height === STACK.blockHeight - STACK.gap));
  assert.ok(segments[9].height > 0 && segments[9].height < STACK.blockHeight - STACK.gap);
  assert.deepEqual(blockSegments(null), []);
});

test('evidence status comes from the persisted calculation route and exception, never a guess', () => {
  const [d, , missing] = arrive.shipments;
  assert.equal(evidenceStatus(d), 'default');
  assert.equal(evidenceStatus(missing), 'missing');
  assert.equal(evidenceStatus(verified.shipments[0]), 'verified');
  assert.equal(evidenceStatus({ status: 'EvidenceQueued' }), 'pending');
  assert.equal(evidenceStatus({ status: 'CalculationQueued' }), 'pending');
  assert.deepEqual(Object.keys(EVIDENCE_COLOURS).sort(), ['default', 'missing', 'pending', 'verified']);
  assert.equal(new Set(Object.values(EVIDENCE_COLOURS)).size, 4, 'each status has its own colour');
});

test('stacks land at the destination port, a missing value has no size, and nothing appears without a snapshot', () => {
  assert.deepEqual(evidenceStacks(null), []);
  assert.deepEqual(evidenceStacks({ shipments: [] }), []);
  const stacks = evidenceStacks(arrive);
  assert.deepEqual(stacks.map(stack => [stack.port, stack.id]), [
    ['port-barcelona', 'SHP-031'], ['port-barcelona', 'SHP-040'], ['port-barcelona', 'SHP-042'],
    ['port-sines', 'SHP-026'], ['port-sines', 'SHP-034'], ['port-sines', 'SHP-041']]);
  const gap = stacks.find(stack => stack.id === 'SHP-034');
  assert.deepEqual([gap.status, gap.exposureEUR, gap.defaultEUR], ['missing', null, null]);
  assert.equal(stacks.find(stack => stack.id === 'SHP-026').defaultEUR, 569736);
  const after = evidenceStacks(verified, stacks);
  const sokhna = after.find(stack => stack.id === 'SHP-026');
  assert.deepEqual([sokhna.status, sokhna.exposureEUR, sokhna.defaultEUR], ['verified', 245736, 569736]);
  assert.ok(Math.abs(after.reduce((sum, stack) => sum + stack.exposureEUR, 0) - 1262214.01) < .01, 'EUR 1.26m, as on the Insights panel');
  assert.equal(evidenceStacks({ shipments: [{ shipment: { id: 'SHP-9', destination: 'FR' } }] }).length, 0, 'no modelled destination port, no stack');
});

test('while an import recalculates, its last persisted value is held and marked, then replaced', () => {
  const before = evidenceStacks(arrive);
  const queued = { shipments: arrive.shipments.map(item => item.shipment.id === 'SHP-026'
    ? { ...item, status: 'CalculationQueued', calculation: null } : item) };
  const held = evidenceStacks(queued, before).find(stack => stack.id === 'SHP-026');
  assert.deepEqual([held.status, held.exposureEUR, held.recalculating], ['default', 569736, true]);
  const fresh = evidenceStacks(queued).find(stack => stack.id === 'SHP-026');
  assert.deepEqual([fresh.status, fresh.exposureEUR], ['pending', null], 'without a persisted previous value nothing is shown as a size');
  const done = evidenceStacks(verified, evidenceStacks(queued, before)).find(stack => stack.id === 'SHP-026');
  assert.deepEqual([done.status, done.exposureEUR, done.recalculating], ['verified', 245736, false]);
});

test('port tags summarise the persisted totals and say when a value is missing', () => {
  const names = { 'port-sines': 'Sines', 'port-barcelona': 'Barcelona' };
  const tags = Object.fromEntries(portTotals(evidenceStacks(verified)).map(total => [total.port, portTag(total, names[total.port])]));
  assert.equal(tags['port-sines'], 'Sines, 3 imports: CBAM EUR 1.43m \u2192 EUR 0.64m');
  assert.equal(tags['port-barcelona'], 'Barcelona, 3 imports: CBAM EUR 1.35m \u2192 EUR 0.62m');
  const early = Object.fromEntries(portTotals(evidenceStacks(arrive)).map(total => [total.port, portTag(total, names[total.port])]));
  assert.equal(early['port-sines'], 'Sines, 3 imports: CBAM EUR 0.70m + 1 missing');
  assert.equal(portTag({ imports: 1, missing: 1, pending: 0, verified: 0, exposureEUR: 0, defaultEUR: 0 }, 'Sines'), 'Sines, 1 import: evidence missing');
});

test('transition timing is eased, bounded, staggered per stack and settles to the final state without animation', () => {
  assert.equal(transitionProgress(0), 0);
  assert.equal(transitionProgress(-3), 0);
  assert.equal(transitionProgress(STORY_TIMING.shrink), 1);
  assert.equal(transitionProgress(Infinity), 1, 'reduced motion and deterministic capture show the end state');
  assert.equal(transitionProgress(NaN), 1);
  let previous = 0;
  for (let t = 0; t <= STORY_TIMING.shrink; t += .05) { const value = transitionProgress(t); assert.ok(value >= previous - 1e-12 && value <= 1); previous = value; }
  assert.ok(Math.abs(transitionProgress(STORY_TIMING.shrink / 2) - .5) < 1e-9, 'symmetric ease');
  assert.equal(transitionProgress(STORY_TIMING.stagger * 2, 2), 0, 'the third stack starts after two staggers');
  assert.ok(transitionProgress(1, 0) > transitionProgress(1, 1));
  assert.ok(STORY_TIMING.shrink + 3 * STORY_TIMING.stagger < 5, 'four shrinks finish within one spoken sentence');
  assert.ok(EVIDENCE_SCENES.includes('verified') && EVIDENCE_SCENES.includes('results') && !EVIDENCE_SCENES.includes('radar'));
});

// Growth read-back shaped run (apps/cbam-backend growth.present_progress and the recorded trace).
const SIGNALS = [
  ['SIG-LIS-METRO', 'Lisbon', -9.14, 38.72, '15000'], ['SIG-LIS-INFRA', 'Lisbon', -9.1, 38.75, '8000'],
  ['SIG-VLC-PORT', 'Valencia', -.38, 39.47, '20000'], ['SIG-BIO-UREA', 'Bilbao', -2.93, 43.26, '4000'],
].map(([id, city, lon, lat, tonnes]) => ({ id, city, lon, lat, tonnes }));
const catalog = { signals: SIGNALS };
const call = (turn, id, name, args, status) => ({ turn, id, name, arguments: args, status });
const trace = [
  { turn: 1, tools: [call(1, 'a', 'list_signals', {}, 'listed')] },
  { turn: 2, tools: SIGNALS.map((signal, index) => call(2, `r${index}`, 'read_signal', { signalId: signal.id }, signal.id === 'SIG-BIO-UREA' ? 'hostile-text-flagged' : 'read')) },
];
const live = [
  { turn: 3, id: 'e0', name: 'evaluate_match', signalId: 'SIG-LIS-METRO', supplyId: 'SUP-SOKHNA', field: null, status: 'feasible' },
  { turn: 3, id: 'e1', name: 'evaluate_match', signalId: 'SIG-LIS-METRO', supplyId: 'SUP-TANGIER', field: null, status: 'feasible' },
  { turn: 3, id: 'e2', name: 'evaluate_match', signalId: 'SIG-LIS-INFRA', supplyId: 'SUP-SOKHNA', field: null, status: 'missing' },
];
const scanning = { status: 'Scanning', trace, progress: { lastTools: [...trace[1].tools.slice(-2).map(tool => ({ turn: 2, ...tool, signalId: tool.arguments.signalId })), ...live] } };

test('scan events merge the recorded trace with the live tail once each, keeping the backend tool statuses', () => {
  const events = scanEvents(scanning);
  assert.equal(events.length, 1 + SIGNALS.length + live.length, 'the overlapping live tail is not duplicated');
  assert.deepEqual(events.map(event => event.name).slice(0, 2), ['list_signals', 'read_signal']);
  assert.equal(events.find(event => event.signalId === 'SIG-BIO-UREA').status, 'hostile-text-flagged');
  assert.equal(events.at(-1).supplyId, 'SUP-SOKHNA');
  assert.deepEqual(scanEvents(null), []);
  assert.equal(toolStatus({ name: 'read_signal', result: { hostileInstructionDetected: true } }), 'hostile-text-flagged');
  assert.equal(toolStatus({ name: 'evaluate_match', result: { status: 'NeedsFacts' } }), 'missing');
  assert.equal(toolStatus({ name: 'evaluate_match', result: { rejected: true } }), 'rejected');
  assert.equal(toolStatus({ name: 'conclude', result: {} }), 'concluded');
});

test('beacons follow the agent: read, being evaluated, then the concluded class with a short honest reason', () => {
  assert.deepEqual(radarBeacons(null, scanning), []);
  const open = radarBeacons(catalog, null);
  assert.ok(open.every(beacon => beacon.status === 'signal' && !beacon.hostile && !beacon.live));
  const mid = Object.fromEntries(radarBeacons(catalog, scanning).map(beacon => [beacon.id, beacon]));
  assert.equal(mid['SIG-LIS-METRO'].status, 'checking');
  assert.deepEqual(mid['SIG-LIS-METRO'].checks, [{ supplyId: 'SUP-SOKHNA', result: 'feasible' }, { supplyId: 'SUP-TANGIER', result: 'feasible' }]);
  assert.equal(mid['SIG-VLC-PORT'].status, 'read');
  assert.ok(mid['SIG-BIO-UREA'].hostile && mid['SIG-BIO-UREA'].live);
  const concluded = { ...scanning, status: 'Concluded', artifact: {
    opportunities: [{ signalId: 'SIG-LIS-METRO', supplyId: 'SUP-SOKHNA' }],
    declined: [{ signalId: 'SIG-VLC-PORT', reason: 'Verified intensity 0.820000 tCO2e/t exceeds the customer threshold 0.70.' },
      { signalId: 'SIG-BIO-UREA', reason: 'Earliest arrival 2026-11-18 is after the delivery window closes 2026-11-16.' }],
    needsFacts: [{ signalId: 'SIG-LIS-INFRA', fields: ['priceEURPerTonne'] }] } };
  const end = Object.fromEntries(radarBeacons(catalog, concluded).map(beacon => [beacon.id, beacon]));
  assert.deepEqual([end['SIG-LIS-METRO'].status, end['SIG-LIS-METRO'].supplyId], ['opportunity', 'SUP-SOKHNA']);
  assert.deepEqual([end['SIG-VLC-PORT'].status, end['SIG-VLC-PORT'].tag], ['declined', 'Above carbon cap']);
  assert.deepEqual([end['SIG-BIO-UREA'].status, end['SIG-BIO-UREA'].tag, end['SIG-BIO-UREA'].hostile], ['declined', 'Misses delivery date', true]);
  assert.deepEqual([end['SIG-LIS-INFRA'].status, end['SIG-LIS-INFRA'].tag], ['needs', 'Needs price']);
  assert.ok(Object.values(end).every(beacon => !beacon.live));
  for (const status of ['signal', 'read', 'checking', 'opportunity', 'declined', 'needs', 'hostile']) assert.match(RADAR_COLOURS[status], /^#[0-9a-f]{6}$/);
});

test('decline tags are short and derived from the recorded reason or the deterministic evaluations', () => {
  assert.equal(declineTag({ reason: 'Customer requires verified embedded emissions; this supplier is Unverified.' }), 'Supplier unverified');
  assert.equal(declineTag({ reason: 'The 1.2 tCO2e/t threshold needs verified evidence; this supplier is Unverified.' }), 'Supplier unverified');
  assert.equal(declineTag({ reason: 'Verified intensity 0.82 exceeds the customer threshold 0.70.' }), 'Above carbon cap');
  assert.equal(declineTag({ reason: 'Margin 3.1% is below the 8% policy minimum.' }), 'Margin too low');
  assert.equal(declineTag({ reason: 'Not a fit.', evaluations: [{ reasons: ['Available 4000 t is below the requested 9000 t; split supply is not implemented.'] }] }), 'Not enough volume');
  assert.equal(declineTag({ reason: 'Not a fit.' }), 'Declined');
  assert.equal(needsTag(['priceEURPerTonne']), 'Needs price');
  assert.equal(needsTag(['freightEURPerTonne', 'otherEURPerTonne']), 'Needs freight, other costs');
  assert.equal(needsTag([]), 'Needs facts');
});

test('co-located signals are spread apart for display only; distant ones keep their place', () => {
  const placed = separateMarkers(SIGNALS.map(signal => ({ ...signal })), .55);
  const [metro, infra, valencia] = placed;
  const position = marker => [(marker.lon - 15) * 2 + marker.offset[0], -(marker.lat - 36) * 2 + marker.offset[1]];
  const gap = Math.hypot(...position(metro).map((value, index) => value - position(infra)[index]));
  assert.ok(gap >= .55 - 1e-9, `Lisbon beacons are ${gap} apart`);
  assert.deepEqual(valencia.offset, [0, 0]);
  assert.equal(metro.lon, -9.14, 'geography is never rewritten');
});

test('the choreography never replays history on entry and keeps a bounded queue that always keeps the flagged read', () => {
  const played = new Set(), events = scanEvents(scanning);
  assert.deepEqual(newEvents(events, played, true), [], 'first look only records');
  assert.deepEqual(newEvents(events, played, false), []);
  const later = [...events, { key: 'x', signalId: 'SIG-VLC-PORT', name: 'evaluate_match', status: 'infeasible' }];
  assert.deepEqual(newEvents(later, played, false).map(event => event.key), ['x']);
  const flood = Array.from({ length: 30 }, (_, index) => ({ key: `k${index}`, signalId: 'SIG-LIS-METRO', status: 'feasible' }));
  flood.splice(3, 0, { key: 'hostile', signalId: 'SIG-BIO-UREA', status: 'hostile-text-flagged' });
  const queue = enqueueTouches([], flood);
  assert.equal(queue.length, STORY_TIMING.queueLimit);
  assert.ok(queue.some(event => event.key === 'hostile'));
  assert.equal(queue.at(-1).key, 'k29');
  assert.deepEqual(enqueueTouches([], [{ key: 'n', signalId: null }]), [], 'tool calls without a signal (list, conclude) do not move the probe');
});

test('panel coverage is measured on the projected bounds', () => {
  const rect = { left: 0, right: 100, top: 0, bottom: 100 };
  assert.equal(coveredShare(rect, []), 0);
  assert.equal(coveredShare(rect, [{ left: -10, right: 200, top: -10, bottom: 200 }]), 1);
  const half = coveredShare(rect, [{ left: 0, right: 50, top: 0, bottom: 100 }]);
  assert.ok(half > .4 && half < .6);
  assert.equal(coveredShare(rect, [], { left: 50, right: 1000, top: 0, bottom: 1000 }) > .4, true, 'off-screen counts as hidden');
  assert.equal(coveredShare(null, []), 1);
});

test('evidence layer draws final heights at rest, replays the change on request and releases its resources', () => {
  const layer = new EvidenceLayer(THREE);
  layer.setAnchors({ 'port-sines': { name: 'Sines', position: [0, 0, 0] }, 'port-barcelona': { name: 'Barcelona', position: [20, 0, 0] } });
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, .1, 400); camera.position.set(0, 6, 8);
  const target = new THREE.Vector3();
  layer.setStacks(evidenceStacks(arrive)); layer.update({ camera, target });
  const view = id => layer.stacks.get(id);
  assert.equal(view('SHP-026').blocks.count, 6);
  assert.equal(view('SHP-034').blocks.count, 0); assert.ok(view('SHP-034').glyph.visible, 'a missing value shows an open frame and a question mark');
  layer.setStacks(evidenceStacks(verified, evidenceStacks(arrive)));
  assert.ok(layer.update({ camera, target, dt: .1, animate: true }), 'the change animates while motion is on');
  assert.equal(view('SHP-026').blocks.count, 6, 'still near the default height at first');
  layer.update({ camera, target });
  assert.equal(view('SHP-026').blocks.count, 3, 'reduced motion shows the verified value at once');
  assert.ok(view('SHP-026').frame.visible, 'the default-value cost stays visible as an outline');
  assert.equal(view('SHP-041').frame.visible, false, 'a default-value stack needs no outline');
  assert.equal(view('SHP-026').material.userData.uniforms.stripes.value, 0);
  assert.equal(view('SHP-041').material.userData.uniforms.stripes.value, 1, 'default values keep the estimate hatching');
  layer.replay(1);
  layer.update({ camera, target, dt: .5, animate: true });
  assert.equal(view('SHP-026').blocks.count, 6, 'replay starts from the default-value height');
  for (let i = 0; i < 40; i++) layer.update({ camera, target, dt: .25, animate: true });
  assert.equal(view('SHP-026').blocks.count, 3);
  assert.deepEqual(layer.tags().map(tag => tag.text).sort(), ['Barcelona, 3 imports: CBAM EUR 1.35m \u2192 EUR 0.62m', 'Sines, 3 imports: CBAM EUR 1.43m \u2192 EUR 0.64m']);
  layer.covered = new Set(['port-sines']); layer.update({ camera, target });
  assert.deepEqual(layer.tags().map(tag => tag.id), ['evidence-port-barcelona'], 'a cluster hidden behind panels has no tag');
  layer.setStacks([]); assert.equal(layer.group.visible, false); assert.equal(layer.stacks.size, 0);
  layer.dispose();
});

test('radar layer shows the probe only while the scan runs, marks the ignored instruction and tags the outcome', () => {
  const ground = (lon, lat) => new THREE.Vector3(2 * (lon - 15), 0, -2 * (lat - 36));
  const layer = new RadarLayer(THREE, ground), origins = { 'SUP-SOKHNA': [32.35, 29.6], 'SUP-TANGIER': [-5.5, 35.88] };
  const data = run => ({ beacons: separateMarkers(radarBeacons(catalog, run)), events: scanEvents(run), running: run?.status === 'Scanning', origins });
  layer.setData(data(scanning)); layer.update({});
  assert.ok(layer.probe.visible, 'the probe hovers over the last touched signal');
  const bilbao = layer.beacons.get('SIG-BIO-UREA');
  assert.ok(bilbao.shield.visible);
  const texts = () => layer.tags().filter(tag => tag.kind !== 'anchor').map(tag => tag.text);
  assert.deepEqual(texts(), ['Bilbao: hidden instruction ignored']);
  assert.equal(layer.tags().filter(tag => tag.kind === 'anchor').length, SIGNALS.length, 'one text-free anchor per beacon for the key');
  // A new live tool call is choreographed: the probe travels before the beacon changes state.
  const next = { ...scanning, progress: { lastTools: [...scanning.progress.lastTools, { turn: 3, id: 'e9', name: 'evaluate_match', signalId: 'SIG-VLC-PORT', supplyId: 'SUP-TANGIER', status: 'infeasible' }] } };
  layer.setData(data(next));
  assert.equal(layer.beacons.get('SIG-VLC-PORT').display, 'read');
  layer.update({ dt: .05, animate: true, clock: 1 });
  assert.ok(layer.touch);
  for (let i = 0; i < 40; i++) layer.update({ dt: .05, animate: true, clock: 1 + i * .05 });
  assert.equal(layer.beacons.get('SIG-VLC-PORT').display, 'checking');
  const concluded = { ...next, status: 'Concluded', artifact: { opportunities: [{ signalId: 'SIG-LIS-METRO', supplyId: 'SUP-SOKHNA' }],
    declined: [{ signalId: 'SIG-VLC-PORT', reason: 'Verified intensity 0.82 exceeds the customer threshold 0.70.' }, { signalId: 'SIG-BIO-UREA', reason: 'Earliest arrival is after the delivery window closes.' }],
    needsFacts: [{ signalId: 'SIG-LIS-INFRA', fields: ['priceEURPerTonne'] }] } };
  layer.setData(data(concluded)); layer.update({});
  assert.equal(layer.probe.visible, false);
  assert.deepEqual(texts().sort(), ['Bilbao: Misses delivery date', 'Bilbao: hidden instruction ignored', 'Lisbon: Needs price', 'Valencia: Above carbon cap']);
  assert.ok([...layer.arcs.values()].some(arc => arc.final && arc.mesh.visible), 'the shortlisted supply route is drawn');
  layer.hidden = new Set(['SIG-VLC-PORT', 'SIG-LIS-METRO']); layer.update({});
  assert.equal(layer.beacons.get('SIG-VLC-PORT').root.visible, false, 'a beacon behind panels is not drawn half-cut');
  assert.ok(!texts().some(text => text.startsWith('Valencia')) && !layer.tags().some(tag => tag.id.endsWith('SIG-VLC-PORT')));
  assert.ok(![...layer.arcs.values()].some(arc => arc.final && arc.mesh.visible), 'nor its supply route');
  assert.equal(layer.beaconBounds().length, SIGNALS.length);
  layer.hidden = new Set();
  layer.dispose();
  // The flagged read gets its own unhurried beat: the probe shakes its head, the shield pops, then it carries on.
  const fresh = new RadarLayer(THREE, ground), start = { status: 'Scanning', trace: [trace[0]], progress: { lastTools: [] } };
  fresh.setData(data(start)); fresh.update({});
  fresh.setData(data({ ...start, trace }));
  let shook = false;
  for (let i = 0; i < 200 && !fresh.beacons.get('SIG-BIO-UREA').shieldShown; i++) fresh.update({ dt: .05, animate: true, clock: i * .05 });
  for (let i = 0; i < 10; i++) { fresh.update({ dt: .05, animate: true, clock: 10 + i * .05 }); shook ||= Math.abs(fresh.probe.rotation.y) > .1; }
  assert.ok(shook && fresh.beacons.get('SIG-BIO-UREA').shield.visible);
  fresh.dispose();
});
