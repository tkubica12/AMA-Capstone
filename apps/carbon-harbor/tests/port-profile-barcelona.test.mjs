import test from 'node:test';
import assert from 'node:assert/strict';
import * as profileModule from '../src/port-profile-barcelona.mjs';
import { validatePortProfile } from '../src/port-profile-contract.mjs';

const { PORT_PROFILE } = profileModule;
const EPSILON = 1e-12;
const keys = value => Object.keys(value).sort();

test('the shared strict v2 validator accepts the explicit Barcelona layout unchanged', () => {
  assert.equal(validatePortProfile(PORT_PROFILE), PORT_PROFILE);
});

function visitData(value, visit, path = 'PORT_PROFILE') {
  if (value === null || typeof value !== 'object') {
    assert.ok(['string', 'number', 'boolean'].includes(typeof value), `${path}: plain data only`);
    if (typeof value === 'number') assert.ok(Number.isFinite(value), `${path}: finite number`);
    return;
  }
  assert.equal(Object.getPrototypeOf(value), Array.isArray(value) ? Array.prototype : Object.prototype,
    `${path}: plain object or array`);
  assert.equal(Object.getOwnPropertySymbols(value).length, 0, `${path}: no symbol settings`);
  for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
    assert.ok(Object.hasOwn(descriptor, 'value'), `${path}.${key}: no executable accessor`);
    if (Array.isArray(value) && key === 'length') continue;
    assert.equal(descriptor.enumerable, true, `${path}.${key}: no hidden settings`);
    visitData(descriptor.value, visit, `${path}.${key}`);
  }
  if (Array.isArray(value))
    assert.equal(Object.keys(value).length, value.length, `${path}: no sparse array entries`);
  visit(value, path);
}

test('Barcelona exports only the v2 layout schema and retains its own building family', () => {
  assert.deepEqual(keys(profileModule), ['PORT_PROFILE']);
  assert.deepEqual(keys(PORT_PROFILE), ['container', 'identity', 'kind', 'palette', 'portId', 'schemaVersion']);
  assert.equal(PORT_PROFILE.schemaVersion, 2);
  assert.equal(PORT_PROFILE.portId, 'port-barcelona');
  assert.equal(PORT_PROFILE.kind, 'container');
  assert.equal(PORT_PROFILE.identity, 'Illustrative Barcelona twin-bank stepped transit yard');
  assert.notEqual(PORT_PROFILE.identity, 'Illustrative Barcelona ordered sawtooth transit yard');
  assert.ok(PORT_PROFILE.identity.length < 100);
  assert.deepEqual(keys(PORT_PROFILE.palette), ['accent', 'metal', 'roof', 'wall']);
  assert.deepEqual(keys(PORT_PROFILE.container), ['buildingId', 'layout', 'siloHeights', 'stackColors', 'stackHeights']);
  assert.deepEqual(keys(PORT_PROFILE.container.layout), ['craneXs', 'stacks']);
  assert.equal(PORT_PROFILE.container.buildingId, PORT_PROFILE.portId);
  // Only the v2 stack centers and crane Xs are movable, not the building/silos,
  // crane Y/Z/orientation, landmarks, camera or shared geometry dimensions.
  assert.equal(Object.hasOwn(PORT_PROFILE, 'bulk'), false);
});

test('all data is plain, finite and JSON-round-trippable without callbacks or hidden state', () => {
  visitData(PORT_PROFILE, () => {});
  assert.deepEqual(JSON.parse(JSON.stringify(PORT_PROFILE)), PORT_PROFILE);
});

test('every object and array is deeply immutable, including all mutation paths', () => {
  const before = JSON.stringify(PORT_PROFILE);
  let visited = 0;
  visitData(PORT_PROFILE, (value, path) => {
    visited++;
    assert.equal(Object.isFrozen(value), true, path);
    assert.equal(Object.isExtensible(value), false, path);
    const firstKey = Object.keys(value)[0];
    assert.throws(() => { value[firstKey] = null; }, TypeError, `${path}: replacement`);
    assert.throws(() => { delete value[firstKey]; }, TypeError, `${path}: deletion`);
    assert.throws(() => { value.extra = true; }, TypeError, `${path}: extension`);
    assert.throws(() => Object.defineProperty(value, firstKey, { value: null }), TypeError,
      `${path}: property redefinition`);
    assert.throws(() => Object.setPrototypeOf(value, null), TypeError, `${path}: prototype replacement`);
    if (Array.isArray(value)) {
      assert.throws(() => value.push(1), TypeError, `${path}: append`);
      assert.throws(() => value.splice(0, 1), TypeError, `${path}: splice`);
      assert.throws(() => { value.length = 0; }, TypeError, `${path}: truncate`);
    }
  });
  assert.equal(visited, 15);
  assert.equal(JSON.stringify(PORT_PROFILE), before);
});

test('the existing three silos and six nonempty columns remain within finite height bounds', () => {
  const { siloHeights, stackHeights, stackColors } = PORT_PROFILE.container;
  assert.equal(siloHeights.length, 3);
  assert.equal(stackHeights.length, 6);
  assert.equal(stackColors.length, 6);
  for (const height of siloHeights) {
    assert.ok(Number.isFinite(height));
    assert.ok(height >= .65 && height <= 1.085);
    assert.ok(.14 + height <= 1.225 + EPSILON);
  }
  for (const count of stackHeights) {
    assert.ok(Number.isFinite(count) && Number.isInteger(count));
    assert.ok(count >= 1 && count <= 3);
    assert.ok(.14 + count * .16 <= .62 + EPSILON);
  }
});

test('alternating two/three-high columns restore fifteen containers without changing auxiliary silos', () => {
  const { stackHeights, siloHeights } = PORT_PROFILE.container;
  assert.deepEqual(stackHeights, [2, 3, 2, 3, 2, 3]);
  assert.equal(new Set(stackHeights).size, 2);
  for (let pair = 0; pair < 3; pair++) {
    const first = pair * 2;
    assert.equal(stackHeights[first + 1] - stackHeights[first], 1);
    assert.deepEqual(stackHeights.slice(first, first + 2), stackHeights.slice(0, 2));
  }
  const total = stackHeights.reduce((total, count) => total + count, 0);
  assert.equal(total, 15);
  assert.ok(total >= 13 && total <= 17);
  assert.deepEqual(siloHeights, [.65, .65, .65]);
});

test('restored height rhythm crosses the hall valley but remains below the unchanged roof crests', () => {
  // These are fixed local Y values from world, port-buildings and port-landmarks,
  // not proof of production integration, projected visibility or rendered quality.
  const ground = .14, containerHeight = .16, hallValley = .56;
  const hallCrest = .56 + .23 + .022;
  const stackTops = PORT_PROFILE.container.stackHeights.map(count => ground + count * containerHeight);
  assert.deepEqual(stackTops.map(top => Number(top.toFixed(2))), [.46, .62, .46, .62, .46, .62]);
  assert.equal(stackTops.filter(top => top > hallValley).length, 3);
  assert.ok(stackTops.every(top => hallCrest - top >= .192 - EPSILON));
  assert.ok(PORT_PROFILE.container.siloHeights.every(height => ground + height <= hallCrest - .02));
  for (let first = 0; first < stackTops.length; first += 2)
    assert.ok(Math.abs(stackTops[first + 1] - stackTops[first] - containerHeight) < EPSILON);
});

test('six exact axis-aligned centers meet every frozen range and pairwise footprint gap', () => {
  const { stacks } = PORT_PROFILE.container.layout;
  assert.equal(stacks.length, 6);
  for (const [index, center] of stacks.entries()) {
    assert.equal(center.length, 2);
    const [x, z] = center;
    assert.ok(Number.isFinite(x) && x >= -1.30 && x <= 1.10);
    assert.ok(Number.isFinite(z) && z >= -.32 && z <= .16);
    for (const [otherX, otherZ] of stacks.slice(index + 1)) {
      const dx = Math.abs(x - otherX), dz = Math.abs(z - otherZ);
      assert.ok(dx >= .29 - EPSILON || dz >= .42 - EPSILON);
      assert.ok(dx - .23 >= .06 - EPSILON || dz - .36 >= .06 - EPSILON);
    }
  }
});

test('two mirrored ordered freight banks have a larger central operational aisle', () => {
  const { stacks } = PORT_PROFILE.container.layout;
  assert.deepEqual(stacks, [[-1.08, .08], [-.62, .08], [-.31, .08],
    [.31, .08], [.62, .08], [1.08, .08]]);
  const gaps = stacks.slice(1).map(([x], index) => x - stacks[index][0] - .23);
  assert.ok(Math.abs(gaps[2] - .39) < EPSILON);
  assert.ok(gaps.filter((_, index) => index !== 2).every(gap => gap < gaps[2]));
  assert.ok(Math.min(...gaps) >= .08 - EPSILON);
  for (let index = 0; index < 3; index++) {
    assert.equal(stacks[index][0], -stacks[5 - index][0]);
    assert.equal(stacks[index][1], stacks[5 - index][1]);
  }
});

test('wide paired cranes stay ordered and bounded while leaving Y/Z/orientation consumer-owned', () => {
  const { craneXs, stacks } = PORT_PROFILE.container.layout;
  assert.equal(craneXs.length, 2);
  assert.deepEqual(craneXs, [-1.08, 1.08]);
  assert.ok(craneXs.every(x => Number.isFinite(x) && x >= -1.10 && x <= 1.10));
  assert.ok(craneXs[1] - craneXs[0] >= 1.35);
  assert.ok(craneXs[1] - craneXs[0] > .95 - (-.95));
  assert.equal(craneXs[0], stacks[0][0]);
  assert.equal(craneXs[1], stacks[5][0]);
});

test('fixed-footprint arithmetic preserves shed, bogie and running-strip separation', () => {
  // These constants describe the current reused factories, not a rendered or
  // actual-mesh contact verdict. Consumer tests must verify their transformed geometry.
  const { stacks, craneXs } = PORT_PROFILE.container.layout;
  const hallFront = -.2, facadeOffset = .0005, loadingDoorDepth = .03;
  const buildingEnvelopeFront = -.125, craneZ = .49;
  for (const [x, z] of stacks) {
    assert.ok(z - .36 / 2 - (hallFront + facadeOffset + loadingDoorDepth) >= .0695 - EPSILON);
    assert.ok(z - .36 / 2 - buildingEnvelopeFront >= .025 - EPSILON);
    for (const craneX of craneXs) for (const side of [-1, 1]) {
      const footX = craneX + side * .268;
      for (const footZ of [-.29, .01]) {
        const dx = Math.abs(x - footX) - (.23 + .084) / 2;
        const dz = Math.abs(z - (craneZ + footZ)) - (.36 + .14) / 2;
        assert.ok(dx >= .035 - EPSILON || dz >= .035 - EPSILON,
          `stack [${x},${z}] clears bogie [${footX},${craneZ + footZ}]`);
      }
      const railDx = Math.abs(x - footX) - (.23 / 2 + .018);
      const railDz = Math.abs(z - (craneZ - .08)) - (.36 + .64) / 2;
      assert.ok(railDx >= .059 - EPSILON || railDz >= .059 - EPSILON,
        `stack [${x},${z}] clears running-strip head and beds at ${footX}`);
    }
  }
});

test('unchanged muted paint is not the layout and height repair', () => {
  const { stackColors } = PORT_PROFILE.container;
  assert.deepEqual(PORT_PROFILE.palette, {
    wall: '#b8b6aa', roof: '#6b7c82', metal: '#4e626c', accent: '#9b8064',
  });
  assert.deepEqual(stackColors, ['#687c82', '#899592', '#687c82', '#899592', '#687c82', '#899592']);
  for (const color of [...Object.values(PORT_PROFILE.palette), ...stackColors]) {
    assert.match(color, /^#[0-9a-f]{6}$/);
    const channels = color.slice(1).match(/../g).map(channel => parseInt(channel, 16));
    assert.ok(Math.max(...channels) - Math.min(...channels) <= 64, `${color}: restrained chroma`);
    assert.ok(channels.every(channel => channel >= 64 && channel <= 200), `${color}: muted range`);
  }
  assert.equal(new Set(stackColors).size, 2);
  assert.deepEqual(stackColors.slice(0, 2), stackColors.slice(2, 4));
  assert.deepEqual(stackColors.slice(0, 2), stackColors.slice(4, 6));
});
