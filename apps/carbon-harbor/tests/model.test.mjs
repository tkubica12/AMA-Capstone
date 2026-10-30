import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateScene, validateIntent, initialState, entityContext, scenarioForWorkspace } from '../src/model.mjs';
import { interpolatePose, previewCameraMotion, relief } from '../src/motion.mjs';
import { portPlacement, portPoint, portRelief, containsLand } from '../src/spatial-geometry.mjs';
import { renderRegister, renderInspector, renderContext, renderStory, renderStoryInstallation, renderWorkspace } from '../src/views.mjs';

const scene = JSON.parse(await readFile(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));
const scenarios = JSON.parse(await readFile(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scenarios.json', import.meta.url)));
test('canonical fixture is immutable and twenty views remain available', () => {
  assert.notEqual(validateScene(scene), scene);
  assert.equal(initialState(scene, scenarios).availableViews.length, 20);
  assert.equal(entityContext(scene, 'installation-demo-sokhna').shipment.id, 'shipment-026');
  assert.equal(entityContext(scene, 'port-sines').port.name, 'Sines');
  assert.deepEqual(entityContext(scene, 'port-tangier').linkedShipments.map(ship => ship.id), ['shipment-031']);
  assert.equal(entityContext(scene, 'port-sines').linkedShipments.length, 2);
  assert.equal(entityContext(scene, 'port-tangier').shipment, null);
  assert.equal(scenarioForWorkspace(scenarios, 'Finance').camera, null);
});
test('invalid schema, duplicate anchor and dangling route are rejected', () => {
  assert.throws(() => validateScene({ schemaVersion: 1 }), /schema/);
  const duplicate = structuredClone(scene); duplicate.ports.push(duplicate.ports[0]);
  assert.throws(() => validateScene(duplicate), /duplicate/);
  const dangling = structuredClone(scene); dangling.routes[0].to = 'missing';
  assert.throws(() => validateScene(dangling), /endpoints/);
});
test('intent schema rejects executable extras, invalid revisions and missing fields', () => {
  assert.equal(validateIntent('review.request', { artifactId: 'draft', revision: 3, role: 'authorised-declarant' }).boundary, 'view-only-intent-no-business-execution');
  assert.throws(() => validateIntent('review.request', { artifactId: 'draft', revision: 0, role: 'declarant' }), /revision/);
  assert.throws(() => validateIntent('entity.select', { entityId: 'port-sines', source: 'pointer', command: 'execute' }), /fields/);
  assert.throws(() => validateIntent('file.submit', {}), /Unknown/);
  assert.throws(() => validateIntent('workspace.open', { workspaceId: 'invented' }), /workspaceId/);
  assert.throws(() => validateIntent('layer.select', { layerId: 'invented' }), /layerId/);
  assert.throws(() => validateIntent('timeline.mode', { mode: 'live-AIS', time: 0 }), /timeline/);
  assert.throws(() => validateIntent('story.chapter', { chapterId: 'invented' }), /chapterId/);
  assert.throws(() => validateIntent('entity.select', { entityId: 'port-sines', source: 'AI-approved' }), /source/);
});
test('camera interpolation is bounded, continuous and exact at endpoints', () => {
  const from = scene.cameraConventions.presets.overview, to = scene.cameraConventions.presets['reverse-network'];
  assert.deepEqual(interpolatePose(from, to, -1), from);
  assert.deepEqual(interpolatePose(from, to, 2), to);
  for (const a of Object.values(scene.cameraConventions.presets)) for (const b of Object.values(scene.cameraConventions.presets)) {
    let previous;
    for (let step = 0; step <= 100; step++) {
      const pose = interpolatePose(a, b, step / 100), offset = pose.position.map((value, index) => value - pose.target[index]);
      const polar = Math.acos(offset[1] / Math.hypot(...offset)) * 180 / Math.PI;
      assert.ok(polar >= 25 && polar <= 70, `Camera path polar angle ${polar} exceeds its envelope`);
      if (previous) assert.ok(Math.hypot(...pose.position.map((value, index) => value - previous[index])) < 5);
      previous = pose.position;
    }
    assert.deepEqual(interpolatePose(a, b, 0), a); assert.deepEqual(interpolatePose(a, b, 1), b);
  }
  for (const lat of [25, 32, 45, 49]) for (const lon of [-12, 8, 34, 43]) assert.ok(relief(lon, lat) >= 0 && relief(lon, lat) <= 2);
});
test('preview orbit is twice as fast but retains its arc and gently zooms only out from the safe fit', () => {
  const period = 2 * Math.PI / .36;
  for (const harbor of [false, true]) {
    const center = harbor ? -.55 : -.9, amplitude = harbor ? .12 : .28;
    assert.deepEqual(previewCameraMotion(0, harbor), { theta: center, zoomFactor: 1 });
    assert.equal(previewCameraMotion(period / 2, harbor).zoomFactor, .975);
    assert.ok(Math.abs(previewCameraMotion(period, harbor).theta - center) < 1e-12);
    assert.equal(previewCameraMotion(period, harbor).zoomFactor, 1);
    let previous = previewCameraMotion(0, harbor);
    for (let step = 1; step <= 7200; step++) {
      const time = step / 60, motion = previewCameraMotion(time, harbor);
      assert.ok(motion.theta >= center - amplitude && motion.theta <= center + amplitude);
      assert.ok(motion.zoomFactor >= .975 && motion.zoomFactor <= 1);
      assert.ok(Math.abs(motion.theta - previous.theta) <= amplitude * .36 / 60 + 1e-12);
      assert.ok(Math.abs(motion.zoomFactor - previous.zoomFactor) <= .0125 * .36 / 60 + 1e-12);
      assert.deepEqual(previewCameraMotion(time, harbor), motion);
      previous = motion;
    }
    const oldInitialSpeed = amplitude * .18;
    const newInitialSpeed = (previewCameraMotion(.0001, harbor).theta - center) / .0001;
    assert.ok(Math.abs(newInitialSpeed / oldInitialSpeed - 2) < 1e-8);
  }
  for (const invalid of [-1, NaN, Infinity, '12']) assert.throws(() => previewCameraMotion(invalid), RangeError);
});
test('identity icon angles retain deterministic bounded motion without changing the ordinary inspector pose', () => {
  for (const center of [-.9, .95, -1.35]) {
    assert.deepEqual(previewCameraMotion(0, false, center), { theta: center, zoomFactor: 1 });
    for (const time of [1, 4, 12, 30, 60]) {
      const icon = previewCameraMotion(time, false, center), standard = previewCameraMotion(time);
      assert.ok(Math.abs((icon.theta - center) - (standard.theta + .9)) < 1e-12);
      assert.equal(icon.zoomFactor, standard.zoomFactor);
      assert.ok(icon.theta >= center - .28 && icon.theta <= center + .28);
    }
  }
  for (const invalid of [NaN, Infinity, -Infinity, '0', 4]) assert.throws(() => previewCameraMotion(0, false, invalid), RangeError);
  assert.deepEqual(previewCameraMotion(0), { theta: -.9, zoomFactor: 1 });
});
test('every representative berth fits pinned coastline water without changing its geographic anchor', async () => {
  const land = JSON.parse(await readFile(new URL('../data/land.json', import.meta.url)));
  const placements = scene.ports.map(port => portPlacement(port, land.polygons));
  for (const [index, placement] of placements.entries()) {
    const port = scene.ports[index];
    assert.deepEqual(portPoint(port, placement, [0, 0]), port.longitudeLatitude);
    assert.ok(placement.waterPoints.length >= 25);
    assert.ok(placement.waterPoints.every(point => !containsLand(land.polygons, point)), `${port.id} berth overlaps land`);
    assert.ok(placement.landSideBuildings >= 3);
    assert.ok(portRelief(...port.longitudeLatitude, placements) <= .036);
    assert.deepEqual(portPlacement(port, land.polygons), placement);
  }
});
test('linked transport, installation identity and filter never borrow unrelated evidence', () => {
  const tangier = renderContext(scene, { selectedId: 'port-tangier', timeline: 'current' }, true);
  assert.match(tangier, /Linked SHP-031/);
  assert.match(tangier, /2026-04-08/);
  assert.doesNotMatch(tangier, /2026-04-02/);
  const sines = renderContext(scene, { selectedId: 'port-sines' }, true);
  assert.match(sines, /2 linked shipments/);
  assert.doesNotMatch(sines, /Verifier missing/);
  const installation = renderInspector(scene, { selectedId: 'installation-demo-tangier', workspace: 'Installations' });
  assert.match(installation, /<h2>Demo Tangier Fertilisers/);
  assert.doesNotMatch(installation, /Synthetic exhibit v1/);
  const filtered = renderRegister(scene, { selectedId: 'shipment-031', registerFilter: 'planned' });
  assert.doesNotMatch(filtered, /data-select="shipment-026"/);
  assert.match(filtered, /data-select="shipment-031"/);
  assert.match(renderStory({ chapter: 'evidence' }), /source-excerpt/);
});
test('empty selection never implies a default shipment or source authority', () => {
  for (const workspace of ['World', 'Shipments', 'Installations', 'Evidence', 'Documents']) {
    const state = { workspace, selectedId: null, registerFilter: 'all' };
    const inspector = renderInspector(scene, state);
    assert.match(inspector, /data-empty-selection/);
    assert.doesNotMatch(inspector, /SHP-026|shipment-026|data-action="source"|data-action="evidence-request"/);
    assert.doesNotMatch(renderRegister(scene, state), /aria-pressed="true"/);
    assert.match(renderContext(scene, state, true), /0 linked shipments/);
    assert.equal(entityContext(scene, null).shipment, null);
  }
  assert.match(renderInspector(scene, { workspace: 'Finance', selectedId: null }), /Conditional annual scenario/);
  assert.match(renderInspector(scene, { workspace: 'Declarations', selectedId: null }), /Annual 2026/);
});
test('miniature surfaces retain entity identity and truth without redundant camera pause controls', () => {
  const state = { workspace: 'World', selectedId: 'shipment-031', registerFilter: 'all' };
  const register = renderRegister(scene, state);
  assert.equal((register.match(/<canvas /g) ?? []).length, 3);
  assert.equal((register.match(/data-model-framing="icon"/g) ?? []).length, 3);
  assert.doesNotMatch(renderInspector(scene, state), /data-model-framing="icon"/);
  assert.match(register, /data-action="register-mode"/);
  assert.doesNotMatch(register, /data-action="preview-motion"|Pause camera|Play camera/);
  assert.doesNotMatch(register, /data-action="undefined"|<img/);
  assert.match(renderInspector(scene, state), /data-model-kind="vessel" data-model-id="shipment-031"/);
  assert.match(renderInspector(scene, { ...state, selectedId: 'port-tangier' }), /data-model-kind="port" data-model-id="port-tangier"/);
  assert.doesNotMatch(renderInspector(scene, { ...state, selectedId: null }), /data-model-kind/);
  const scenario = scenarios.find(item => item.id === 'world-reverse-installation');
  const installation = renderWorkspace(scene, { workspace: 'Installations', selectedId: 'installation-demo-tangier' }, scenario);
  assert.match(installation, /data-model-kind="port" data-model-id="port-tangier"/);
  assert.doesNotMatch(installation, /not live tracking or a surveyed site/, 'the preview carries no repeated disclaimer');
  assert.doesNotMatch(installation, /SHP-026|Verifier evidence missing/);
  for (const markup of [installation, renderInspector(scene, state), renderInspector(scene, { ...state, selectedId: 'port-tangier' })]) {
    assert.doesNotMatch(markup, /data-action="preview-motion"|Pause camera|Play camera/);
    assert.match(markup, /data-model-kind/);
  }
});
test('Story carries one linked installation detail only in its evidence chapter', () => {
  const state = { mode: 'story', chapter: 'evidence', selectedId: 'shipment-026' };
  const detail = renderStoryInstallation(scene, state);
  assert.equal((detail.match(/<canvas /g) ?? []).length, 1);
  assert.match(detail, /data-model-kind="port" data-model-id="port-ain-sokhna"/);
  assert.match(detail, /Demo Sokhna Cement/);
  assert.match(detail, /not a surveyed site/);
  assert.doesNotMatch(detail, /data-action="preview-motion"/);
  for (const chapter of ['stakes', 'value', 'control', 'decision']) assert.equal(renderStoryInstallation(scene, { ...state, chapter }), '');
  for (const selectedId of [null, 'shipment-031', 'shipment-034']) assert.equal(renderStoryInstallation(scene, { ...state, selectedId }), '');
  assert.equal(renderStoryInstallation(scene, { ...state, mode: 'work' }), '');
});
