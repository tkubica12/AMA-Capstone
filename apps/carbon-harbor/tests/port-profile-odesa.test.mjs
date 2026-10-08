import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as profileModule from '../src/port-profile-odesa.mjs';
import { validatePortProfile } from '../src/port-profile-contract.mjs';
import { PORT_PROFILE as SINES_PROFILE } from '../src/port-profile-sines.mjs';
import { PORT_PROFILE as AIN_SOKHNA_PROFILE } from '../src/port-profile-ain-sokhna.mjs';

const { PORT_PROFILE } = profileModule;
const SILO_BASE_Y = .58, CAP_HEIGHT = .085, MIN_CLEARANCE = .015;
const SILO_RADIUS = .225;
const tolerance = (...values) => Number.EPSILON * 16 * Math.max(1, ...values.map(Math.abs));
const keys = object => Object.keys(object).sort();
const capTop = height => SILO_BASE_Y + height + CAP_HEIGHT;
const meanHeight = profile => profile.bulk.siloHeights.reduce((sum, height) => sum + height, 0) /
  profile.bulk.siloHeights.length;
const circleRectangleGap = ([x, z], [centerX, centerZ], width, depth, radius = SILO_RADIUS) =>
  Math.hypot(Math.max(Math.abs(x - centerX) - width / 2, 0),
    Math.max(Math.abs(z - centerZ) - depth / 2, 0)) - radius;

function freeze(value) {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

function assertRange(value, min, max) {
  assert.ok(Number.isFinite(value), 'dimension must be finite');
  assert.ok(value >= min && value <= max, `${value} outside [${min}, ${max}]`);
}

function assertGallery(bulk) {
  assertRange(bulk.galleryY, 1.50, 1.87);
  const highestCap = Math.max(...bulk.siloHeights.map(capTop));
  const clearance = bulk.galleryY - highestCap;
  assert.ok(clearance + tolerance(bulk.galleryY, highestCap) >= MIN_CLEARANCE,
    `gallery clearance ${clearance} is below ${MIN_CLEARANCE}`);
}

function visitData(value, visitObject) {
  if (value !== null && typeof value === 'object') {
    assert.equal(Object.getPrototypeOf(value), Array.isArray(value) ? Array.prototype : Object.prototype);
    assert.equal(Object.getOwnPropertySymbols(value).length, 0);
    visitObject(value);
    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value))) {
      assert.ok(Object.hasOwn(descriptor, 'value'), 'plain data has no accessor settings');
      visitData(descriptor.value, visitObject);
    }
  } else {
    assert.ok(typeof value === 'string' || typeof value === 'number', 'only string/number leaves');
    if (typeof value === 'number') assert.ok(Number.isFinite(value), 'all numbers must be finite');
  }
}

test('exports only the exact bulk profile schema and binds to canonical Odesa', () => {
  assert.deepEqual(keys(profileModule), ['PORT_PROFILE']);
  assert.deepEqual(keys(PORT_PROFILE), ['bulk', 'identity', 'kind', 'palette', 'portId', 'schemaVersion']);
  assert.equal(PORT_PROFILE.schemaVersion, 2);
  assert.equal(PORT_PROFILE.portId, 'port-odesa');
  assert.equal(PORT_PROFILE.kind, 'bulk');
  assert.deepEqual(keys(PORT_PROFILE.bulk), ['eastOfficeHeight', 'galleryY', 'layout', 'siloHeights', 'westOfficeHeight']);
  assert.deepEqual(keys(PORT_PROFILE.bulk.layout), ['officeZ', 'silos']);
  assert.deepEqual(keys(PORT_PROFILE.palette), ['accent', 'metal', 'roof', 'wall']);
  assert.match(PORT_PROFILE.identity, /^Illustrative /);
  assert.ok(PORT_PROFILE.identity.length <= 100);
  assert.equal(Object.hasOwn(PORT_PROFILE, 'container'), false);

  const scene = JSON.parse(readFileSync(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url), 'utf8'));
  const port = scene.ports.find(({ id }) => id === PORT_PROFILE.portId);
  assert.ok(port);
  assert.equal(port.landmarkId, 'landmark-vorontsov');
  assert.equal(port.modelId, 'model-odesa-working-port');
});

test('the shared validator accepts the exact immutable v2 recipe without alteration', () => {
  const before = JSON.stringify(PORT_PROFILE);
  assert.equal(validatePortProfile(PORT_PROFILE), PORT_PROFILE);
  assert.equal(JSON.stringify(PORT_PROFILE), before);
});

test('profile is finite plain data and round-trips without executable settings', () => {
  visitData(PORT_PROFILE, () => {});
  assert.deepEqual(JSON.parse(JSON.stringify(PORT_PROFILE)), PORT_PROFILE);
  assert.ok(Array.isArray(PORT_PROFILE.bulk.siloHeights));
  assert.equal(PORT_PROFILE.bulk.siloHeights.length, 3);
  assert.deepEqual(keys(PORT_PROFILE.bulk.siloHeights), ['0', '1', '2']);
});

test('every nested object and array is frozen against replacement, extension and deletion', () => {
  const before = JSON.stringify(PORT_PROFILE);
  visitData(PORT_PROFILE, object => {
    assert.ok(Object.isFrozen(object));
    assert.equal(Reflect.set(object, 'unexpected', 1), false);
    assert.throws(() => Object.setPrototypeOf(object, null), TypeError);
    for (const key of Object.keys(object)) {
      assert.equal(Reflect.set(object, key, null), false);
      assert.equal(Reflect.deleteProperty(object, key), false);
      assert.throws(() => { object[key] = null; }, TypeError);
      assert.throws(() => Object.defineProperty(object, key, { configurable: true }), TypeError);
    }
  });
  assert.throws(() => PORT_PROFILE.bulk.siloHeights.push(1.19), TypeError);
  assert.throws(() => PORT_PROFILE.bulk.siloHeights.splice(0, 1), TypeError);
  assert.throws(() => { PORT_PROFILE.bulk.siloHeights.length = 0; }, TypeError);
  assert.throws(() => PORT_PROFILE.bulk.layout.silos.reverse(), TypeError);
  assert.throws(() => PORT_PROFILE.bulk.layout.silos[0].push(0), TypeError);
  assert.throws(() => { PORT_PROFILE.bulk.layout.silos[0].length = 0; }, TypeError);
  assert.throws(() => PORT_PROFILE.bulk.layout.officeZ.splice(0, 1, .26), TypeError);
  assert.equal(JSON.stringify(PORT_PROFILE), before);
});

test('three exact centers form a tall grain elbow with an open southeast forecourt and an L-shaped gallery', () => {
  const { silos, officeZ } = PORT_PROFILE.bulk.layout;
  assert.deepEqual(silos, [[-.92, -.12], [-.92, -.65], [-.18, -.65]]);
  assert.deepEqual(officeZ, [.44, -.38]);
  assert.deepEqual(PORT_PROFILE.bulk.siloHeights, [1.10, 1.18, 1.18]);
  assert.equal(silos.length, PORT_PROFILE.bulk.siloHeights.length);
  assert.equal(new Set(silos.map(([x]) => x)).size, 2);
  assert.equal(new Set(silos.map(([, z]) => z)).size, 2);
  assert.ok(silos.every(([x, z]) => x !== -.18 || z !== -.12), 'The old southeast silo is physically absent');
  assert.equal(SINES_PROFILE.bulk.siloHeights.length - silos.length, 1, 'Different tower counts survive shared regional scale');

  for (let index = 1; index < silos.length; index++) {
    const [x, z] = silos[index], [previousX, previousZ] = silos[index - 1];
    assert.notEqual(x === previousX, z === previousZ, 'each gallery segment has one nonzero axis');
    const expectedLength = index === 2 ? .74 : .53;
    assert.ok(Math.abs(Math.hypot(x - previousX, z - previousZ) - expectedLength) <= tolerance(expectedLength));
  }
  const width = Math.max(...silos.map(([x]) => x)) - Math.min(...silos.map(([x]) => x)) + 2 * SILO_RADIUS;
  const depth = Math.max(...silos.map(([, z]) => z)) - Math.min(...silos.map(([, z]) => z)) + 2 * SILO_RADIUS;
  assert.ok(Math.abs(width - 1.19) <= tolerance(width));
  assert.ok(Math.abs(depth - .98) <= tolerance(depth));
  assert.ok(width < 2.04 * .60, 'under 60% of the old four-wide wall span, with genuine fore-aft depth');
});

test('every center stays in the permitted envelope and every pair has real shell clearance', () => {
  const { silos, officeZ } = PORT_PROFILE.bulk.layout;
  for (const [index, [x, z]] of silos.entries()) {
    assertRange(x, -.95, .70);
    assertRange(z, -.65, -.12);
    assertRange(x, -1.02, .8);
    assert.deepEqual(keys(silos[index]), ['0', '1']);
    for (const [otherX, otherZ] of silos.slice(index + 1)) {
      const spacing = Math.hypot(x - otherX, z - otherZ);
      assert.ok(spacing + tolerance(spacing) >= .50, 'minimum contractual center separation');
      assert.ok(spacing - 2 * SILO_RADIUS + tolerance(spacing) >= .08, 'recipe leaves .08 between shell surfaces');
      assert.ok(spacing - 2 * (.2265 + .004) > .06, 'retained shell bands also stay separated');
    }
  }
  assertRange(officeZ[0], .26, .46);
  assertRange(officeZ[1], -.38, -.25);
});

test('the shifted west office clears front-left silo without relying on the collector recess', () => {
  const { silos, officeZ } = PORT_PROFILE.bulk.layout;
  const westGaps = silos.map(center => circleRectangleGap(center, [-1.3, officeZ[0]], .72, .57));
  const eastGaps = silos.map(center => circleRectangleGap(center, [1.31, officeZ[1]], .56, .65));
  assert.ok(Math.min(...westGaps) > .05, 'even the full unrecessed west roof leaves .05 clearance');
  assert.ok(Math.min(...eastGaps) > 0, 'the unchanged east roof clears every silo');
  assert.ok(circleRectangleGap(silos[0], [-1.3, .26], .72, .57) < 0, 'original office Z would collide with the new front-left silo');

  const westShellRear = officeZ[0] - .52 / 2;
  const frontLeftLadderFront = silos[0][1] + .231 + .0125;
  const frontLeftFootFront = silos[0][1] + .17 + .05;
  assert.ok(westShellRear > frontLeftLadderFront, 'office also clears the retained ladder-foot footprint');
  assert.ok(westShellRear > frontLeftFootFront, 'office also clears the forward support-foot footprint');
});

test('widened rear-east station clears conservative fixed road-light head, arm and support-foot envelopes', () => {
  const { silos } = PORT_PROFILE.bulk.layout;
  const height = .5825, lampZ = -.84, bandRadius = .2265 + .004;
  // industrialLights' road head: .12 scale, +/- .8 long and .5 wide, plus .025 bevel.
  const headWidth = 2 * (.8 + .025) * .12 * height;
  const headDepth = 2 * (.5 + .025) * .12 * height;
  for (const lampX of [-1.52, -.55, .55, 1.52]) {
    const direction = lampX < 0 ? 1 : -1;
    const headCenter = [lampX + direction * .235 * height, lampZ];
    const armCenter = [lampX + direction * .175 * height / 2, lampZ];
    for (const center of silos) {
      assert.ok(circleRectangleGap(center, headCenter, headWidth, headDepth, bandRadius) > 0,
        'shell and bands clear even the detailed head bounding rectangle');
      assert.ok(circleRectangleGap(center, armCenter, (.175 + 2 * .012) * height,
        2 * .012 * height, bandRadius) > 0, 'shell and bands clear the complete arm bounding rectangle');
      for (const dx of [-.17, .17]) for (const dz of [-.20, 0]) {
        const halfCombinedFootprint = (.07 + .105 * height) / 2;
        assert.ok(Math.abs(center[0] + dx - lampX) > halfCombinedFootprint ||
          Math.abs(center[1] + dz - lampZ) > halfCombinedFootprint,
        'v2 support feet clear the fixed lamp base');
      }
    }
  }
  const oldHead = [-.55 + .235 * height, lampZ];
  assert.ok(circleRectangleGap([-.39, -.65], oldHead, headWidth, headDepth, bandRadius) < 0,
    'the rejected narrower rear-east position is caught by the head guard');
});

test('shared validation rejects malformed, out-of-bounds and intersecting layout variants', () => {
  for (const change of [
    p => { delete p.bulk.layout; },
    p => { p.bulk.layout.extra = 1; },
    p => { p.bulk.layout.silos.pop(); },
    p => { p.bulk.layout.silos[0] = [-.92]; },
    p => { p.bulk.layout.silos[0][0] = -.950001; },
    p => { p.bulk.layout.silos[0][0] = .700001; },
    p => { p.bulk.layout.silos[0][1] = -.650001; },
    p => { p.bulk.layout.silos[0][1] = -.119999; },
    p => { p.bulk.layout.silos[0][1] = NaN; },
    p => { p.bulk.layout.silos[1] = [-.92, -.619999]; },
    p => { p.bulk.layout.officeZ = [.44]; },
    p => { p.bulk.layout.officeZ[0] = .259999; },
    p => { p.bulk.layout.officeZ[0] = .460001; },
    p => { p.bulk.layout.officeZ[1] = -.380001; },
    p => { p.bulk.layout.officeZ[1] = -.249999; },
    p => { p.bulk.layout.officeZ[1] = Infinity; },
  ]) {
    const profile = structuredClone(PORT_PROFILE);
    change(profile);
    assert.throws(() => validatePortProfile(freeze(profile)));
  }
});

test('silos, gallery and office roofs remain within the existing bulk-terminal envelope', () => {
  const bulk = PORT_PROFILE.bulk;
  bulk.siloHeights.forEach(height => assertRange(height, .65, 1.19));
  assertGallery(bulk);
  assertRange(bulk.westOfficeHeight, .28, .40);
  assertRange(bulk.eastOfficeHeight, .22, .29);

  // Derived from bulkTerminal: .16 office base, unchanged roof offsets/thicknesses.
  const westRoofTop = .16 + bulk.westOfficeHeight + .022 + .045 / 2;
  const eastRoofTop = .16 + bulk.eastOfficeHeight + .018 + .035 / 2;
  assert.ok(westRoofTop <= .6045 + tolerance(westRoofTop));
  assert.ok(eastRoofTop <= .4855 + tolerance(eastRoofTop));
  assert.ok(westRoofTop + .07 <= .6745 + tolerance(westRoofTop));
  assert.ok(Math.max(...bulk.siloHeights.map(capTop)) <= 1.855 + tolerance(1.855));
  assert.ok(bulk.galleryY + .15 <= 2.02 + tolerance(2.02));

  const highestCap = Math.max(...bulk.siloHeights.map(capTop));
  assert.ok(Math.abs(bulk.galleryY - highestCap - .025) <= tolerance(bulk.galleryY));
  assert.ok(bulk.galleryY - .035 / 2 > highestCap, 'platform underside clears the tallest cap too');
});

test('gallery guard tolerates floating roundoff at the exact minimum but rejects real shortfalls', () => {
  for (const height of [1.10, 1.16, 1.18, 1.19]) {
    const bulk = { siloHeights: [height, height, height, height], galleryY: capTop(height) + MIN_CLEARANCE };
    assert.doesNotThrow(() => assertGallery(bulk));
    assert.throws(() => assertGallery({ ...bulk, galleryY: bulk.galleryY - 1e-9 }), /gallery clearance/);
  }
  for (const galleryY of [1.49, 1.870001, NaN, Infinity, -Infinity])
    assert.throws(() => assertGallery({ ...PORT_PROFILE.bulk, galleryY }));
  assert.throws(() => assertGallery({ siloHeights: [1.18, NaN, 1.18, 1.10], galleryY: 1.87 }));
});

test('a tall paired rear crest and one front shoulder keep the open grain elbow taller than the other bulk sites', () => {
  const { siloHeights: heights, westOfficeHeight, eastOfficeHeight } = PORT_PROFILE.bulk;
  assert.equal(new Set(heights).size, 2, 'two repeated levels rather than arbitrary height noise');
  assert.equal(heights.length, 3, 'One front shoulder rather than the previous four-tower block');
  assert.equal(heights[1], heights[2], 'paired rear crest');
  assertRange(heights[1] - heights[0], .05, .10);
  assert.ok(Math.min(...heights) >= 1.08, 'All retained grain towers stay tall');
  assert.ok(heights.reduce((sum, height) => sum + height, 0) / heights.length >= 1.13);
  assert.ok(Math.max(...heights) - Math.min(...heights) <= .10, 'compact roof rhythm');
  assert.ok(westOfficeHeight > eastOfficeHeight, 'low unequal offices anchor the dense silo court');
  assert.ok(.16 + westOfficeHeight < SILO_BASE_Y, 'office walls remain below the silo shell bases');
  assert.ok(meanHeight(PORT_PROFILE) > meanHeight(SINES_PROFILE));
  assert.ok(meanHeight(PORT_PROFILE) > meanHeight(AIN_SOKHNA_PROFILE));
});

test('restrained cool masonry and metal share a coherent palette with a muted accent', () => {
  const channels = color => color.match(/[0-9a-f]{2}/g).map(value => parseInt(value, 16));
  for (const color of Object.values(PORT_PROFILE.palette)) {
    assert.match(color, /^#[0-9a-f]{6}$/);
    const rgb = channels(color);
    assert.ok(Math.max(...rgb) - Math.min(...rgb) <= 32, 'restrained chroma, no vivid yard colors');
  }
  for (const role of ['wall', 'roof', 'metal']) {
    const [red, green, blue] = channels(PORT_PROFILE.palette[role]);
    assert.ok(blue > green && green > red, `${role} retains a cool material bias`);
  }
  const average = color => channels(color).reduce((sum, value) => sum + value, 0) / 3;
  assert.ok(average(PORT_PROFILE.palette.wall) - average(PORT_PROFILE.palette.metal) >= 40);
  assert.ok(average(PORT_PROFILE.palette.metal) > average(PORT_PROFILE.palette.roof));
  assert.ok(average(PORT_PROFILE.palette.accent) < average(PORT_PROFILE.palette.wall));
});
