import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { normalizeScene, normalizeScenarios } from '../src/scene-schema.mjs';
import { curveForRoute, harborlightRouteClearances } from '../src/routes.mjs';
const scene = JSON.parse(fs.readFileSync(new URL('../data/scene.json', import.meta.url), 'utf8'));
test('canonical identities/positions/budgets remain data-driven; bridge road is lifted above the real deck', () => {
  const normalized = normalizeScene(scene);
  assert.equal(normalized.cities.length, 3);
  assert.deepEqual(normalized.landmarks.map(item => item.id), ['harbor-beacon', 'arched-bridge', 'glass-conservatory']);
  assert.deepEqual(normalized.landmarks.map(item => item.type), ['lighthouse', 'bridge', 'dome']);
  assert.equal(normalized.cities.reduce((sum, city) => sum + city.buildingBudget, 0), 30);
  assert.deepEqual(normalized.landmarks[2].position, [9, 5]);
  assert(normalized.routes[0].points3.some(point => point[1] > 2.7));
  assert.equal(scene.routes[0].points.length, 4, 'Input remains untouched');
});
test('unknown prose geometry never becomes executable geometry commands', () => {
  const invalid = structuredClone(scene);
  invalid.entities.at(-1).geometryType = 'run arbitrary code';
  assert.throws(() => normalizeScene(invalid), /geometryType/);
  invalid.entities.at(-1).geometryType = 'dome'; invalid.entities[0].buildingBudget = 100000;
  assert.throws(() => normalizeScene(invalid), /budget/);
  invalid.entities[0].buildingBudget = 11;
  assert.throws(() => normalizeScene(invalid), /slots/, 'No repeated-position buildings to pad geometry counts');
});
test('bridge road cannot spline-overshoot above its flat deck', () => {
  const route = normalizeScene(scene).routes[0];
  const curve = curveForRoute(route);
  const highest = Math.max(...route.points3.map(point => point[1]));
  for (const point of curve.getSpacedPoints(500)) {
    assert(point.y <= highest + 1e-8);
    if (Math.abs(point.x) < 4.4 && Math.abs(point.z + 5) < .01) assert(Math.abs(point.y - highest) < .01);
  }
});
test('corrected routes clear the dome/channel and the closed water route has no tangent jump', () => {
  const normalized = normalizeScene(scene);
  const { roadClearance, channelClearance } = harborlightRouteClearances(normalized);
  assert(roadClearance >= .5, `Dome/road edge clearance ${roadClearance}`);
  const water = curveForRoute(normalized.routes.find(route => route.id === 'harbor-water'));
  assert(channelClearance >= .5, `Marker ring/channel corridor clearance ${channelClearance}`);
  assert(water.closed, 'A repeated final water waypoint is an explicit closed loop');
  assert(water.getPointAt(0).distanceTo(water.getPointAt(1)) < 1e-10);
  assert(water.getTangentAt(0).dot(water.getTangentAt(1)) > .9999, 'Position continuity alone does not prove orientation continuity');
});
test('known original route collisions fail the measurable layout guards', () => {
  const original = structuredClone(scene);
  original.routes[0].points.at(-1)[2] = 4;
  original.routes[1].points = [[-10, .2, 9], [0, .2, 5], [0, .2, -4], [8, .2, 8]];
  const result = harborlightRouteClearances(normalizeScene(original));
  assert(result.roadClearance < 0);
  assert(result.channelClearance < 0);
});
test('parent canonical scenario arrays retain views and explicitly bind picking/held-out paths', () => {
  const input = JSON.parse(fs.readFileSync(new URL('../data/scenarios.json', import.meta.url), 'utf8'));
  const view = { id: 'concept-view', camera: { position: [26, 24, 30], target: [0, 0, 0] }, time: 0 };
  const scenarios = normalizeScenarios([view, ...input]);
  assert.equal(scenarios.pickEntityIds.length, 4);
  assert.equal(scenarios.heldOut[0].id, 'reverse-crossing');
  assert.equal(scenarios.heldOut[0].steps.length, 7);
  assert.deepEqual(scenarios.frames, [view]);
  assert.deepEqual(normalizeScenarios(scenarios), scenarios, 'Existing native object format remains compatible');
});
test('camera-only or untrusted-command scenarios cannot acquire fabricated interaction evidence', () => {
  assert.throws(() => normalizeScenarios([{ id: 'overview', camera: { position: [1, 2, 3] } }]), /camera-only/);
  const input = JSON.parse(fs.readFileSync(new URL('../data/scenarios.json', import.meta.url), 'utf8'));
  input[1].steps.push({ action: 'shell', command: 'untrusted' });
  assert.throws(() => normalizeScenarios(input), /fixed declarative/);
});
