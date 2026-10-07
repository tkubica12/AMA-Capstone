import test from 'node:test';
import assert from 'node:assert/strict';
import * as profileModule from '../src/port-profile-sines.mjs';
import { validatePortProfile } from '../src/port-profile-contract.mjs';

const { PORT_PROFILE } = profileModule;
const precision = 1e-12;
const inRange = (value, min, max) => {
  assert.ok(Number.isFinite(value), `Expected finite number, received ${String(value)}`);
  assert.ok(value >= min && value <= max, `${value} is outside [${min}, ${max}]`);
};
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) <= precision,
  `${actual} differs from ${expected}`);

test('shared validator accepts the explicit immutable Sines v2 layout unchanged', () => {
  assert.equal(validatePortProfile(PORT_PROFILE), PORT_PROFILE);
});

test('Sines exports only the exact bulk-profile schema, with no geography or executable settings', () => {
  assert.deepEqual(Object.keys(profileModule), ['PORT_PROFILE']);
  assert.deepEqual(Reflect.ownKeys(PORT_PROFILE).sort(),
    ['schemaVersion', 'portId', 'kind', 'identity', 'palette', 'bulk'].sort());
  assert.equal(PORT_PROFILE.schemaVersion, 2);
  assert.equal(PORT_PROFILE.portId, 'port-sines');
  assert.equal(PORT_PROFILE.kind, 'bulk');
  assert.equal(PORT_PROFILE.identity, 'Illustrative Atlantic stepped works');
  assert.deepEqual(Reflect.ownKeys(PORT_PROFILE.palette).sort(), ['wall', 'roof', 'metal', 'accent'].sort());
  assert.deepEqual(Reflect.ownKeys(PORT_PROFILE.bulk).sort(),
    ['siloHeights', 'galleryY', 'westOfficeHeight', 'eastOfficeHeight', 'layout'].sort());
  assert.deepEqual(Reflect.ownKeys(PORT_PROFILE.bulk.layout).sort(), ['silos', 'officeZ'].sort());
  assert.equal(Object.hasOwn(PORT_PROFILE, 'container'), false);
});

test('all nested data are plain, finite, JSON-round-trippable and deeply frozen', () => {
  const seen = new Set();
  const inspect = value => {
    if (typeof value === 'number') {
      assert.ok(Number.isFinite(value));
      return;
    }
    if (typeof value === 'string') return;
    assert.ok(value !== null && typeof value === 'object', 'Only plain data are allowed');
    assert.ok(!seen.has(value), 'No cycles or shared mutable references');
    seen.add(value);
    assert.equal(Object.getPrototypeOf(value), Array.isArray(value) ? Array.prototype : Object.prototype);
    assert.equal(Object.isFrozen(value), true);
    assert.equal(Object.getOwnPropertySymbols(value).length, 0);
    if (Array.isArray(value)) {
      assert.deepEqual(Reflect.ownKeys(value),
        [...Array.from({ length: value.length }, (_, index) => String(index)), 'length'],
        'Arrays have exactly their dense indices and length, without extra data');
    }
    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value))) {
      assert.ok(Object.hasOwn(descriptor, 'value'), 'Getters and setters are not plain data');
      inspect(descriptor.value);
    }
  };
  inspect(PORT_PROFILE);
  assert.deepEqual(JSON.parse(JSON.stringify(PORT_PROFILE)), PORT_PROFILE);
});

test('root, palette, bulk settings and silo array reject direct and structural mutation', () => {
  const before = structuredClone(PORT_PROFILE);
  for (const mutate of [
    () => { PORT_PROFILE.kind = 'container'; },
    () => { PORT_PROFILE.container = {}; },
    () => { PORT_PROFILE.palette = {}; },
    () => { PORT_PROFILE.palette.wall = '#ffffff'; },
    () => { delete PORT_PROFILE.palette.accent; },
    () => { PORT_PROFILE.bulk.galleryY = 2; },
    () => { PORT_PROFILE.bulk.siloHeights = []; },
    () => { PORT_PROFILE.bulk.siloHeights[0] = .65; },
    () => { PORT_PROFILE.bulk.siloHeights.length = 0; },
    () => PORT_PROFILE.bulk.siloHeights.push(.9),
    () => { PORT_PROFILE.bulk.layout = {}; },
    () => { PORT_PROFILE.bulk.layout.silos = []; },
    () => { PORT_PROFILE.bulk.layout.silos[0] = [0, -.4]; },
    () => { PORT_PROFILE.bulk.layout.silos[0][0] = 0; },
    () => { PORT_PROFILE.bulk.layout.silos[0][1] = -.2; },
    () => { PORT_PROFILE.bulk.layout.silos[0].length = 0; },
    () => PORT_PROFILE.bulk.layout.silos[0].push(0),
    () => PORT_PROFILE.bulk.layout.silos.reverse(),
    () => PORT_PROFILE.bulk.layout.silos.push(Object.freeze([0, -.4])),
    () => { PORT_PROFILE.bulk.layout.officeZ = [0, 0]; },
    () => { PORT_PROFILE.bulk.layout.officeZ[0] = .46; },
    () => { PORT_PROFILE.bulk.layout.officeZ[1] = -.25; },
    () => PORT_PROFILE.bulk.layout.officeZ.pop(),
    () => { delete PORT_PROFILE.bulk.layout.officeZ; },
    () => Object.defineProperty(PORT_PROFILE.bulk.layout, 'silos', { value: [] }),
    () => Object.setPrototypeOf(PORT_PROFILE.bulk.layout, null),
    () => Object.defineProperty(PORT_PROFILE.bulk, 'westOfficeHeight', { value: .4 }),
    () => Object.setPrototypeOf(PORT_PROFILE.palette, null),
  ]) assert.throws(mutate, TypeError);
  assert.deepEqual(PORT_PROFILE, before);
});

test('every dimension stays within the frozen bulk contract', () => {
  const { siloHeights, galleryY, westOfficeHeight, eastOfficeHeight, layout } = PORT_PROFILE.bulk;
  assert.equal(siloHeights.length, 4);
  for (const height of siloHeights) inRange(height, .65, 1.19);
  inRange(galleryY, 1.50, 1.87);
  inRange(westOfficeHeight, .28, .40);
  inRange(eastOfficeHeight, .22, .29);
  assert.equal(layout.silos.length, siloHeights.length);
  for (const pair of layout.silos) {
    assert.equal(pair.length, 2);
    inRange(pair[0], -.95, .70);
    inRange(pair[1], -.65, -.12);
  }
  assert.equal(layout.officeZ.length, 2);
  inRange(layout.officeZ[0], .26, .46);
  inRange(layout.officeZ[1], -.38, -.25);
});

test('all six silo pairs preserve the required center spacing and real shell gaps', () => {
  const { silos } = PORT_PROFILE.bulk.layout;
  const radius = .225;
  for (let first = 0; first < silos.length; first++) {
    for (let second = first + 1; second < silos.length; second++) {
      const distance = Math.hypot(silos[first][0] - silos[second][0], silos[first][1] - silos[second][1]);
      assert.ok(distance >= .50, `Silos ${first}/${second} violate minimum center spacing`);
      assert.ok(distance - 2 * radius >= .05, 'Existing-radius shells have a real open gap');
      if (second === first + 1) inRange(distance - 2 * radius, .12, .14);
    }
  }
});

test('four descending stations form a long staggered chain, not a compact paired or three-silo group', () => {
  const { silos, officeZ } = PORT_PROFILE.bulk.layout;
  assert.deepEqual(silos, [[-.92, -.59], [-.39, -.35], [.14, -.57], [.67, -.35]]);
  assert.deepEqual(officeZ, [.35, -.30]);
  assert.equal(silos.length, 4);
  const xs = silos.map(([x]) => x), zs = silos.map(([, z]) => z);
  assert.equal(new Set(xs).size, 4, 'Each silo occupies its own west-to-east station');
  for (let index = 1; index < silos.length; index++) {
    close(xs[index] - xs[index - 1], .53);
    const depthStep = zs[index] - zs[index - 1];
    assert.equal(Math.sign(depthStep), index % 2 ? 1 : -1, 'Alternate front/rear along the ordered gallery');
    inRange(Math.abs(depthStep), .21, .25);
    assert.ok(PORT_PROFILE.bulk.siloHeights[index] < PORT_PROFILE.bulk.siloHeights[index - 1]);
  }
  close(xs.at(-1) - xs[0], 1.59);
  inRange((xs.at(-1) - xs[0]) / (Math.max(...zs) - Math.min(...zs)), 6, 7);
});

test('layout reserves straight collector access and clearance for retained legs and translated ladders', () => {
  const { silos } = PORT_PROFILE.bulk.layout;
  const collectorZ = -.02, halfWidth = .075;
  // conveyorGalleries uses half-width; its rear lower chord is .016 thick.
  const collectorRear = collectorZ - halfWidth * .9 - .008;
  for (const [index, [x, z]] of silos.entries()) {
    inRange(x, -1.02 + .045, .8 - .045);
    inRange(collectorZ - z, .30, .60);
    assert.ok(collectorRear - (z + .17 + .055 / 2) >= .05,
      `Silo ${index} front legs must stay behind the collector`);
    assert.ok(collectorRear - (z + .231 + .012 / 2) >= .015,
      `Silo ${index} ladder rails/rungs must not cross the collector`);
    for (const [otherIndex, [otherX]] of silos.entries()) {
      if (index === otherIndex) continue;
      assert.ok(Math.abs(x - otherX) - .045 - .225 >= .25,
        'Each straight outlet channel clears every neighboring silo/support footprint');
    }
  }
});

test('profile-derived footprints stay on the unchanged quay and offices clear collector and silo footprints', () => {
  const { silos, officeZ } = PORT_PROFILE.bulk.layout;
  const offices = [
    { x: -1.3, z: officeZ[0], halfX: .72 / 2, halfZ: .57 / 2 },
    { x: 1.31, z: officeZ[1], halfX: .56 / 2, halfZ: .65 / 2 },
  ];
  const footprintFits = (minX, maxX, minZ, maxZ) => {
    assert.ok(minX >= -1.8 && maxX <= 1.8, 'Footprint fits unchanged main quay X');
    assert.ok(minZ >= -.925 && maxZ <= .925, 'Footprint fits unchanged main quay Z');
  };
  for (const [x, z] of silos) {
    footprintFits(x - .2305, x + .2305, z - .2305, z + .2435);
    for (const office of offices) {
      const dx = Math.max(Math.abs(x - office.x) - office.halfX, 0);
      const dz = Math.max(Math.abs(z - office.z) - office.halfZ, 0);
      assert.ok(Math.hypot(dx, dz) - .2305 >= .1, 'Silo/band footprint clears the full office roof');
    }
  }
  for (const { x, z, halfX, halfZ } of offices) footprintFits(x - halfX, x + halfX, z - halfZ, z + halfZ);
  const collectorFront = -.02 + .075 * .9 + .008;
  assert.ok(offices[0].z - offices[0].halfZ - collectorFront >= .009,
    'Shifted west eave clears collector even without relying on its corner recess');
  assert.ok(offices[1].x - offices[1].halfX > .8, 'East office remains beyond collector endpoint');
});

test('gallery clears every full cone apex and its deck underside clears the highest cap', () => {
  const { siloHeights, galleryY } = PORT_PROFILE.bulk;
  const shellBottom = .58, capHeight = .085, galleryThickness = .035;
  const caps = siloHeights.map(height => shellBottom + height + capHeight);
  for (const capY of caps) assert.ok(galleryY - capY >= .015 - precision);
  const highestCap = Math.max(...caps);
  close(highestCap, 1.705);
  close(galleryY - highestCap, .045);
  assert.ok(galleryY - galleryThickness / 2 - highestCap >= .025 - precision);
  assert.ok(galleryY + .15 <= 2.02, 'Existing rail offset stays below the previous gallery rail');
});

test('medium west-to-east steps and unequal offices define the silhouette independently of color', () => {
  const { siloHeights, westOfficeHeight, eastOfficeHeight } = PORT_PROFILE.bulk;
  assert.deepEqual(siloHeights, [1.04, .96, .88, .80]);
  assert.equal(new Set(siloHeights).size, 4);
  for (let index = 1; index < siloHeights.length; index++) {
    close(siloHeights[index - 1] - siloHeights[index], .08);
  }
  const mean = siloHeights.reduce((sum, height) => sum + height, 0) / siloHeights.length;
  close(mean, .92);
  inRange(mean, .88, .97);
  inRange(Math.min(...siloHeights), .78, .86);
  inRange(Math.max(...siloHeights), .98, 1.06);
  close(siloHeights[0] - siloHeights.at(-1), .24);
  inRange(westOfficeHeight / eastOfficeHeight, 1.25, 1.45);
});

test('office roof tops remain below their original ceilings with the existing roof offsets', () => {
  const { westOfficeHeight, eastOfficeHeight } = PORT_PROFILE.bulk;
  const officeBottom = .16;
  // world.mjs has west/east roof tops .0445/.0355 above their shell tops.
  const westRoofTop = officeBottom + westOfficeHeight + .0445;
  const eastRoofTop = officeBottom + eastOfficeHeight + .0355;
  close(westRoofTop, .5445);
  close(eastRoofTop, .4455);
  assert.ok(westRoofTop <= .6045);
  assert.ok(eastRoofTop <= .4855);
  assert.ok(westRoofTop > eastRoofTop);
});

test('pale low-chroma silo mass retains navy, steel and restrained copper companion materials', () => {
  assert.deepEqual(PORT_PROFILE.palette, {
    wall: '#c6c7bd', roof: '#263f4a', metal: '#536b76', accent: '#b18046',
  });
  for (const color of Object.values(PORT_PROFILE.palette)) assert.match(color, /^#[0-9a-f]{6}$/);
  assert.equal(new Set(Object.values(PORT_PROFILE.palette)).size, 4);
  const channels = color => color.slice(1).match(/../g).map(channel => Number.parseInt(channel, 16) / 255);
  const luminance = color => channels(color)
    .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const wall = channels(PORT_PROFILE.palette.wall);
  inRange(Math.max(...wall) - Math.min(...wall), 0, .05);
  assert.ok(luminance(PORT_PROFILE.palette.wall) >= .55, 'Focal silo surfaces remain pale');
  assert.ok(luminance(PORT_PROFILE.palette.wall) - luminance(PORT_PROFILE.palette.metal) >= .4);
});
