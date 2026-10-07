import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as profileModule from '../src/port-profile-ain-sokhna.mjs';
import { validatePortProfile } from '../src/port-profile-contract.mjs';

const { PORT_PROFILE } = profileModule;
const keys = value => Object.keys(value).sort();
const EPSILON = 1e-12;

function inspectData(value, path = 'PORT_PROFILE') {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} must be finite`);
    return;
  }
  if (typeof value === 'string') {
    assert.ok(value.length > 0, `${path} must not be empty`);
    return;
  }
  assert.ok(value !== null && typeof value === 'object', `${path} must be plain data`);
  assert.equal(Object.getPrototypeOf(value), Array.isArray(value) ? Array.prototype : Object.prototype);
  assert.equal(Object.getOwnPropertySymbols(value).length, 0);
  assert.ok(Object.isFrozen(value), `${path} must be frozen`);
  const enumerableKeys = Object.keys(value);
  assert.deepEqual(Reflect.ownKeys(value), Array.isArray(value) ? [...enumerableKeys, 'length'] : enumerableKeys);
  if (Array.isArray(value))
    assert.deepEqual(enumerableKeys, Array.from({ length: value.length }, (_, index) => String(index)),
      `${path} must be a dense array without extra properties`);
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    assert.ok(Object.hasOwn(descriptor, 'value'), `${path}.${key} must not be an accessor`);
    inspectData(descriptor.value, `${path}.${key}`);
  }
}

function assertBounded(value, minimum, maximum, label) {
  assert.equal(typeof value, 'number', `${label} must be numeric`);
  assert.ok(Number.isFinite(value), `${label} must be finite`);
  assert.ok(value >= minimum && value <= maximum, `${label}: ${value} outside [${minimum}, ${maximum}]`);
}

test('exports only the exact bulk v2 schema, without world placement or transfer overrides', () => {
  assert.deepEqual(keys(profileModule), ['PORT_PROFILE']);
  assert.deepEqual(keys(PORT_PROFILE), ['bulk', 'identity', 'kind', 'palette', 'portId', 'schemaVersion']);
  assert.equal(PORT_PROFILE.schemaVersion, 2);
  assert.equal(PORT_PROFILE.portId, 'port-ain-sokhna');
  assert.equal(PORT_PROFILE.kind, 'bulk');
  assert.deepEqual(keys(PORT_PROFILE.palette), ['accent', 'metal', 'roof', 'wall']);
  assert.deepEqual(keys(PORT_PROFILE.bulk), ['eastOfficeHeight', 'galleryY', 'layout', 'siloHeights', 'westOfficeHeight']);
  assert.deepEqual(keys(PORT_PROFILE.bulk.layout), ['officeZ', 'silos']);
  assert.equal(Object.hasOwn(PORT_PROFILE, 'container'), false);
  assert.match(PORT_PROFILE.identity, /^Illustrative /);
  assert.match(PORT_PROFILE.identity, /three linked silos/);
  assert.match(PORT_PROFILE.identity, /pale dry-climate/);
  assert.ok(PORT_PROFILE.identity.length <= 160);
});

test('shared v2 validator accepts the explicit three-bank recipe without replacement or normalization', () => {
  const before = JSON.stringify(PORT_PROFILE);
  assert.equal(validatePortProfile(PORT_PROFILE), PORT_PROFILE);
  assert.equal(JSON.stringify(PORT_PROFILE), before);
  assert.deepEqual(PORT_PROFILE.bulk.layout.silos, [[-.70, -.52], [-.15, -.48], [.40, -.52]]);
  assert.deepEqual(PORT_PROFILE.bulk.layout.officeZ, [.38, -.30]);
  assert.deepEqual(PORT_PROFILE.bulk.siloHeights, [.99, 1.04, .99]);
});

test('binds to the canonical illustrative Ain Sokhna scene port', async () => {
  const scene = JSON.parse(await readFile(
    new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url), 'utf8',
  ));
  const ports = scene.ports.filter(port => port.id === PORT_PROFILE.portId);
  assert.equal(ports.length, 1);
  assert.equal(ports[0].name, 'Ain Sokhna');
  assert.equal(ports[0].modelId, 'model-sokhna-working-port');
  assert.match(ports[0].landmarkQualification, /not a surveyed/);
});

test('the complete export is deeply frozen, finite, JSON-round-trippable plain data', () => {
  inspectData(PORT_PROFILE);
  assert.deepEqual(JSON.parse(JSON.stringify(PORT_PROFILE)), PORT_PROFILE);
});

test('every nested object resists replacement, deletion, extension and prototype changes', () => {
  const before = JSON.stringify(PORT_PROFILE);
  const visit = value => {
    if (value === null || typeof value !== 'object') return;
    assert.throws(() => { value.extra = true; }, TypeError);
    assert.throws(() => Object.setPrototypeOf(value, null), TypeError);
    for (const key of Object.keys(value)) {
      const original = value[key];
      assert.throws(() => { value[key] = null; }, TypeError);
      assert.throws(() => { delete value[key]; }, TypeError);
      assert.throws(() => Object.defineProperty(value, key, { value: null }), TypeError);
      visit(original);
    }
    if (Array.isArray(value)) for (const mutate of [
      () => value.push(.7),
      () => value.pop(),
      () => value.splice(0, 1, .7),
      () => value.reverse(),
      () => value.sort(),
      () => value.fill(.7),
      () => { value.length = 0; },
    ]) assert.throws(mutate, TypeError);
  };
  visit(PORT_PROFILE);
  assert.equal(JSON.stringify(PORT_PROFILE), before);
});

test('exactly three matching silo heights and bounded offices implement the authorized bank', () => {
  const { siloHeights, galleryY, westOfficeHeight, eastOfficeHeight } = PORT_PROFILE.bulk;
  assert.ok(Array.isArray(siloHeights));
  assert.equal(siloHeights.length, 3);
  assert.equal(siloHeights.length, PORT_PROFILE.bulk.layout.silos.length);
  siloHeights.forEach((height, index) => assertBounded(height, .65, 1.19, `silo ${index}`));
  assertBounded(galleryY, 1.50, 1.87, 'gallery');
  assertBounded(westOfficeHeight, .28, .40, 'west office');
  assertBounded(eastOfficeHeight, .22, .29, 'east office');
});

test('layout consists of exactly three bounded pairs and two bounded office Z values', () => {
  const { silos, officeZ } = PORT_PROFILE.bulk.layout;
  assert.ok(Array.isArray(silos));
  assert.equal(silos.length, 3);
  silos.forEach((position, index) => {
    assert.ok(Array.isArray(position));
    assert.equal(position.length, 2);
    assertBounded(position[0], -.95, .70, `silo ${index} X`);
    assertBounded(position[1], -.65, -.12, `silo ${index} Z`);
  });
  assert.ok(Array.isArray(officeZ));
  assert.equal(officeZ.length, 2);
  assertBounded(officeZ[0], .26, .46, 'west office Z');
  assertBounded(officeZ[1], -.38, -.25, 'east office Z');
});

test('all three silos retain clear shells while adjacent stations form one close bank', () => {
  const { silos } = PORT_PROFILE.bulk.layout;
  const radius = .225;
  for (let first = 0; first < silos.length; first++) {
    for (let second = first + 1; second < silos.length; second++) {
      const [ax, az] = silos[first], [bx, bz] = silos[second];
      const distance = Math.hypot(bx - ax, bz - az);
      assert.ok(distance + EPSILON >= .50, `${first}/${second} center spacing`);
      assert.ok(distance - radius * 2 >= .10 - EPSILON, `${first}/${second} shell gap`);
      assert.ok(bx - ax - radius * 2 >= .10 - EPSILON, `${first}/${second} transverse gap`);
      if (second === first + 1)
        assert.ok(distance - radius * 2 <= .11, 'short links bind adjacent silos without closing the required separation');
    }
  }
});

test('gallery underside clears the actual tallest cap, including a conservative legacy deck', () => {
  const { siloHeights, galleryY } = PORT_PROFILE.bulk;
  // The shared site uses a .025 deck; the retained legacy platform uses .035.
  const tallestCap = .58 + Math.max(...siloHeights) + .085;
  assert.ok(galleryY + EPSILON >= tallestCap + .015);
  assert.ok(galleryY - .025 / 2 + EPSILON >= tallestCap + .015);
  assert.ok(galleryY - .035 / 2 + EPSILON >= tallestCap + .015);
  assert.ok(Math.abs(tallestCap - 1.705) < EPSILON);
  assert.ok(Math.abs((galleryY - .025 / 2 - tallestCap) - .0375) < EPSILON);
  assert.ok(Math.abs((galleryY - .035 / 2 - tallestCap) - .0325) < EPSILON);
  assert.ok(galleryY + .15 <= 2.02, 'gallery railing stays below its previous upper envelope');
});

test('fixed-bottom offices and shared-site roof thicknesses stay below prior roof envelopes', () => {
  const { westOfficeHeight, eastOfficeHeight } = PORT_PROFILE.bulk;
  const westRoofTop = .16 + westOfficeHeight + .0445;
  const eastRoofTop = .16 + eastOfficeHeight + .035;
  assert.ok(westRoofTop <= .6045 + EPSILON);
  assert.ok(eastRoofTop <= .4855 + EPSILON);
  assert.ok(Math.abs(westRoofTop - .5045) < EPSILON);
  assert.ok(Math.abs(eastRoofTop - .425) < EPSILON);
  assert.ok(westRoofTop + .07 <= .6745 + EPSILON, 'unchanged west roof fixtures remain below their old top');
});

test('compact three-bank chevron retains industrial height without copying the paired or descending four-bank layouts', () => {
  const { siloHeights, galleryY, westOfficeHeight, eastOfficeHeight } = PORT_PROFILE.bulk;
  const [west, center, east] = PORT_PROFILE.bulk.layout.silos;
  const mean = siloHeights.reduce((sum, height) => sum + height, 0) / siloHeights.length;
  assert.equal(new Set(siloHeights).size, 2);
  assert.ok(Math.max(...siloHeights) <= 1.04, 'lower than Odesa tall-bank heights');
  assert.ok(Math.min(...siloHeights) >= .95, 'avoid the rejected short bank');
  assert.ok(mean >= 1, 'restore industrial focal mass with only three silos');
  assert.ok(siloHeights[0] < siloHeights[1]);
  assert.equal(siloHeights[0], siloHeights[2], 'a centered crest, not a descending Sines bank');
  assert.ok(west[0] < center[0] && center[0] < east[0], 'ordered non-returning gallery path');
  assert.ok(Math.abs(east[0] - west[0] - 1.10) < EPSILON,
    'three stations share a 1.10-wide center span rather than the disconnected 1.56 span');
  assert.equal(west[1], east[1]);
  assert.ok(Math.abs(center[1] - west[1] - .04) < EPSILON, 'near-aligned shells retain a shallow center crest');
  assert.ok(galleryY <= 1.76, 'retain rear roof exposure below the tall-bank upper envelope');
  assert.ok(westOfficeHeight <= .31 && eastOfficeHeight <= .24);
  assert.ok(westOfficeHeight > eastOfficeHeight);
});

test('office shells and eaves clear the silo bank and retained collector in plan', () => {
  const { silos, officeZ } = PORT_PROFILE.bulk.layout;
  const offices = [
    { x: -1.30, z: officeZ[0], halfWidth: .72 / 2, halfDepth: .57 / 2 },
    { x: 1.31, z: officeZ[1], halfWidth: .56 / 2, halfDepth: .65 / 2 },
  ];
  for (const office of offices) for (const [x, z] of silos) {
    const dx = Math.max(Math.abs(x - office.x) - office.halfWidth, 0);
    const dz = Math.max(Math.abs(z - office.z) - office.halfDepth, 0);
    assert.ok(Math.hypot(dx, dz) - .225 >= .10, 'silo shell clears the conservative full eave box');
  }
  const collector = { minX: -1.02, maxX: .80, z: -.02, halfDepth: .045 };
  for (const office of offices) {
    assert.ok(office.x - office.halfWidth > collector.maxX ||
      office.x + office.halfWidth < collector.minX ||
      office.z - office.halfDepth > collector.z + collector.halfDepth ||
      office.z + office.halfDepth < collector.z - collector.halfDepth,
    'office eave clears the unchanged collector without relying on a hidden recess');
  }
});

test('palette is pale mineral and light steel, not dark framing or saturated tan camouflage', () => {
  const palette = PORT_PROFILE.palette;
  for (const color of Object.values(palette)) assert.match(color, /^#[0-9a-f]{6}$/);
  assert.equal(new Set(Object.values(palette)).size, 4);
  const rgb = color => [1, 3, 5].map(offset => Number.parseInt(color.slice(offset, offset + 2), 16));
  const brightness = color => {
    const [red, green, blue] = rgb(color);
    return .2126 * red + .7152 * green + .0722 * blue;
  };
  for (const color of Object.values(palette)) {
    const channels = rgb(color);
    assert.ok(Math.max(...channels) - Math.min(...channels) <= 70, 'restrained channel spread');
    assert.ok(channels.every(channel => channel >= 100 && channel <= 230));
  }
  for (const color of [palette.wall, palette.roof, palette.accent]) {
    const [red, green, blue] = rgb(color);
    assert.ok(red > green && green > blue);
  }
  assert.ok(brightness(palette.wall) > brightness(palette.roof));
  assert.ok(brightness(palette.roof) > brightness(palette.metal));
  assert.ok(brightness(palette.accent) < brightness(palette.wall));
  assert.ok(brightness(palette.wall) >= 210, 'pale focal silhouette');
  assert.ok(brightness(palette.metal) >= 150, 'light structure avoids the rejected dark cage');
  assert.ok(brightness(palette.wall) - brightness(palette.metal) >= 40, 'retain readable structure');
  assert.ok(brightness(palette.wall) / brightness(palette.metal) <= 1.5, 'restrained framing contrast');
  assert.ok(Math.max(...rgb(palette.wall)) - Math.min(...rgb(palette.wall)) <= 25, 'dry mineral, not tan');
});
