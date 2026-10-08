import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { PORT_SPATIAL_PROFILES, portSpatialProfile, PORT_PROFILES } from '../src/port-profiles.mjs';
import { terminalLandform } from '../src/terminal-landform.mjs';
import { terminalLandscapeBands } from '../src/terminal-landscape-bands.mjs';
import { createTerminalGroundSampler } from '../src/terminal-ground-sampler.mjs';
import { noise } from '../src/motion.mjs';
import { portPlacement, portPoint, containsLand } from '../src/spatial-geometry.mjs';
import { vesselFootprint } from '../src/vessel-contract.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const source = readFileSync(new URL('../src/coastal-district.mjs', import.meta.url), 'utf8');
const block = source.slice(source.indexOf('const lots = ['), source.indexOf('export function coastalDistrict()'))
  .replaceAll('export function', 'function');
const district = Function('THREE', 'noise',
  `${block}\nreturn {districtShore,districtGrade,districtLandscapeExclusions,lots};`)(THREE, noise);
const options = portId => ({
  portId, dry: portId === 'port-ain-sokhna', noise, districtShore: district.districtShore, districtGrade: district.districtGrade,
});

test('five immutable spatial profiles declare meaningful compact/extended size and no geographic overrides', () => {
  assert.deepEqual(Object.keys(PORT_SPATIAL_PROFILES), Object.keys(PORT_PROFILES));
  const forbidden = ['position', 'rotation', 'berth', 'from', 'to', 'installationId', 'route', 'capacity'];
  const inspect = object => {
    assert.ok(Object.isFrozen(object));
    for (const [key, value] of Object.entries(object)) {
      assert.ok(!forbidden.includes(key), `Spatial profiles cannot override ${key}`);
      if (value && typeof value === 'object') inspect(value);
      if (typeof value === 'number') assert.ok(Number.isFinite(value));
    }
  };
  inspect(PORT_SPATIAL_PROFILES);
  const profiles = Object.values(PORT_SPATIAL_PROFILES);
  assert.equal(new Set(profiles.map(profile => profile.terrain)).size, 5);
  assert.equal(new Set(profiles.map(profile => JSON.stringify(profile.warehouses))).size, 5);
  assert.deepEqual(profiles.map(profile => profile.localScale), [.90, 1, .78, .94, .96]);
  assert.ok((portSpatialProfile('port-barcelona').localScale / portSpatialProfile('port-tangier').localScale) ** 2 > 1.6,
    'Preserve the reviewed extended/compact pair without repeating the rejected undersized Odesa');
  assert.ok(portSpatialProfile('port-odesa').localScale >= .9, 'Restore readable grain-court occupancy');
  for (const profile of profiles) {
    assert.equal(portSpatialProfile(profile.portId), profile);
    assert.ok(profile.localScale >= .7 && profile.localScale <= 1, 'No growth outside the retained envelopes');
    assert.match(profile.identity, /^Illustrative /);
    assert.match(profile.groundColor, /^#[0-9a-f]{6}$/);
    for (const warehouse of profile.warehouses) {
      assert.ok(Math.abs(warehouse.x) + (warehouse.width + .05) / 2 < 3.4);
      assert.ok(warehouse.z - (warehouse.depth + .06) / 2 > -3,
        'Full roof and footing stay on the flat apron, not its sloped road connection');
      assert.ok(warehouse.z + warehouse.depth / 2 + .525 < -.75);
      assert.ok(warehouse.height > .21 && warehouse.width >= .98);
    }
  }
  for (const id of ['port-unknown', '__proto__', 'constructor', 5, null, undefined])
    assert.throws(() => portSpatialProfile(id), /Unknown port spatial/);
});

test('compact renderer scales retain canonical anchors/rotations and keep all 455 original vessel-footprint samples on water', t => {
  const scene = JSON.parse(readFileSync(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));
  const land = JSON.parse(readFileSync(new URL('../data/land.json', import.meta.url)));
  for (const port of scene.ports) {
    const before = JSON.stringify(port), placement = portPlacement(port, land.polygons);
    const localScale = portSpatialProfile(port.id).localScale;
    const rendered = { ...placement, scale: placement.scale * localScale };
    const samples = vesselFootprint(rendered.boatRotation, rendered.berth)
      .map(point => portPoint(port, rendered, point));
    assert.equal(samples.length, 91);
    assert.ok(samples.every(point => !containsLand(land.polygons, point)), 'Shrinking about the anchor must not move the berth onto land');
    assert.deepEqual(rendered.anchor, placement.anchor);
    assert.equal(rendered.rotation, placement.rotation);
    assert.equal(rendered.boatRotation, placement.boatRotation);
    assert.deepEqual(rendered.berth, placement.berth);
    assert.equal(JSON.stringify(port), before, 'No scene geography mutation');
    t.diagnostic(JSON.stringify({ portId: port.id, placementScale: placement.scale,
      localScale, effectiveScale: rendered.scale, waterSamples: samples.length }));
  }
});

test('five genuinely different landforms retain topology, finite normals and exact quay/district contacts', t => {
  const fields = [], coasts = [], geometryCosts = [];
  for (const profile of Object.values(PORT_SPATIAL_PROFILES)) {
    const geometry = terminalLandform(THREE, options(profile.portId));
    try {
      const position = geometry.attributes.position, normal = geometry.attributes.normal;
      assert.equal(position.count, 121 * 91);
      assert.equal(geometry.index.count / 3, 21600);
      assert.equal(geometry.userData.localContext.portId, profile.portId);
      assert.equal(geometry.userData.localContext.terrain, profile.terrain);
      assert.match(geometry.userData.localContext.qualification, /not surveyed/);
      for (const attribute of Object.values(geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
      const heights = [];
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        heights.push(y);
        assert.ok(y >= Math.fround(.11) && y <= Math.fround(1.85));
        const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
        assert.ok(Math.abs(length - 1) < 2e-6 && normal.getY(i) > 0);
        if (z >= -4.3) assert.equal(y, Math.fround(.11));
        if (i >= 121) assert.ok(z > position.getZ(i - 121), 'Warped grid remains a single-valued heightfield');
        if (Math.abs(x) <= 3.8 && i >= 121 * 90) assert.equal(z, Math.fround(-.6),
          'Exact central coastline survives for all terminal/apron contacts');
      }
      const heightAt = createTerminalGroundSampler(geometry);
      for (const [x, z] of [[-3.5, -2.9], [3.5, -2.9], [0, -3.64], [-1.8, -.65], [1.8, -.65]])
        assert.ok(Math.abs(heightAt(x, z) - .11) < 1e-7);
      if (profile.portId === 'port-ain-sokhna') for (const lot of district.lots) {
        assert.ok(Math.abs(heightAt(lot.x, lot.z) - .11) < 1e-7, 'Final arid district grading remains authoritative');
      }
      const field = [];
      for (let x = -18; x <= 18; x += 2) for (let z = -28; z <= -6; z += 2) field.push(heightAt(x, z));
      fields.push(field);
      const coast = Array.from({ length: 121 }, (_, i) => position.getZ(121 * 90 + i));
      coasts.push(coast);
      const stats = {
        portId: profile.portId, minHeight: Math.min(...heights), maxHeight: Math.max(...heights),
        triangles: geometry.index.count / 3, vertices: position.count,
        typedArrayBytes: geometry.index.array.byteLength +
          Object.values(geometry.attributes).reduce((sum, attribute) => sum + attribute.array.byteLength, 0),
        shoreRange: [Math.min(...coast), Math.max(...coast)],
      };
      geometryCosts.push(stats);
      t.diagnostic(JSON.stringify(stats));
    } finally { geometry.dispose(); }
  }
  for (let a = 0; a < fields.length; a++) for (let b = a + 1; b < fields.length; b++) {
    const rms = Math.sqrt(fields[a].reduce((sum, y, i) => sum + (y - fields[b][i]) ** 2, 0) / fields[a].length);
    assert.ok(rms > .13, `Profiles ${a}/${b} must differ in broad relief, not only paint (${rms})`);
    assert.notDeepEqual(coasts[a], coasts[b]);
  }
  assert.ok(geometryCosts[2].maxHeight - geometryCosts[3].maxHeight > 1.1,
    'Tangier ridge versus Odesa low bluff is a real height-scale distinction');
  assert.ok(geometryCosts[1].maxHeight - geometryCosts[0].maxHeight > .35,
    'Western Barcelona hills remain distinct from the low Atlantic headland');
  assert.equal(new Set(geometryCosts.map(cost => cost.typedArrayBytes)).size, 1, 'No triangle-count quality inflation');
});

test('broad relief is deterministic and noise-independent, with independent owned buffers', () => {
  for (const portId of Object.keys(PORT_SPATIAL_PROFILES)) {
    const a = terminalLandform(THREE, { ...options(portId), noise: () => 0 });
    const b = terminalLandform(THREE, { ...options(portId), noise: () => 1 });
    try {
      assert.deepEqual(a.attributes.position.array, b.attributes.position.array);
      assert.notEqual(a.attributes.position.array, b.attributes.position.array);
      assert.deepEqual(a.attributes.normal.array, b.attributes.normal.array);
    } finally { a.dispose(); b.dispose(); }
  }
  for (const portId of ['unknown', null, 1])
    assert.throws(() => terminalLandform(THREE, { ...options('port-sines'), portId }), /spatial profile/);
  assert.throws(() => terminalLandform(THREE, { ...options('port-sines'), dry: true }), /climate/);
});

test('Sokhna restores two connected skyline ranges instead of a plateau or detached patch substitute', () => {
  const revised = terminalLandform(THREE, options('port-ain-sokhna'));
  const retained = terminalLandform(THREE, { ...options('port-ain-sokhna'), portId: undefined });
  try {
    assert.deepEqual(revised.attributes.position.array, retained.attributes.position.array,
      'Retain the baseline connected primary/rear spines, foothills and authoritative district pads');
    const at = createTerminalGroundSampler(revised);
    for (const [x, nearZ, farZ] of [[-15, -12.4, -28], [-5, -11.4, -27], [5, -11.8, -26], [15, -14.2, -26]]) {
      assert.ok(at(x, nearZ) > .95, 'A primary range rises behind foreground machinery');
      assert.ok(at(x, farZ) > .8, 'A separate connected rear range establishes depth');
      assert.ok(at(x, nearZ) - at(x, -21) > .35, 'A visible broad valley separates the layers');
    }
  } finally { revised.dispose(); retained.dispose(); }
});
test('port-specific outcrop counts adapt to context and stay on actual indexed terrain in both tiers', t => {
  for (const portId of Object.keys(PORT_SPATIAL_PROFILES)) {
    const settings = options(portId), geometry = terminalLandform(THREE, settings);
    try {
      const heightAt = createTerminalGroundSampler(geometry);
      const excludedRects = [
        { min: [-20, -4.115], max: [20, -3.165] },
        { min: [-3.8, -3.57], max: [3.8, -.47] },
        ...(settings.dry ? district.districtLandscapeExclusions() : []),
      ];
      for (const detail of [false, true]) {
        const group = terminalLandscapeBands(THREE, { dry: settings.dry, portId, detail, heightAt, excludedRects });
        try {
          assert.ok(group.userData.stats.triangles <= 12000);
          assert.ok(group.userData.stats.maximumSampledFaceError <= .004);
          const patches = group.userData.bands.reduce((sum, band) => sum + band.patches.length, 0);
          if (portId === 'port-odesa') assert.equal(patches, 3, 'The flat bluff is not scattered with mountain outcrops');
          if (portId === 'port-ain-sokhna') {
            assert.equal(patches, 0, 'Connected desert relief lives in the landform, not detached outcrop meshes');
            assert.equal(group.children.length, 0);
          }
          group.updateMatrixWorld(true);
          for (const mesh of group.children) {
            const position = mesh.geometry.attributes.position, rises = mesh.geometry.attributes.terrainRise;
            for (let i = 0; i < position.count; i++) {
              const point = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
              const rise = point.y - heightAt(point.x, point.z);
              assert.ok(rise >= -.00002 && rise <= .22);
              assert.ok(Math.abs(rise - rises.getX(i)) <= .00002, 'Actual emitted vertices, not analytic height claims');
            }
          }
          t.diagnostic(JSON.stringify({ portId, detail, patches, ...group.userData.stats }));
          const disposed = new Map();
          for (const mesh of group.children) for (const resource of [mesh.geometry, mesh.material]) {
            disposed.set(resource, 0); resource.addEventListener('dispose', () => disposed.set(resource, disposed.get(resource) + 1));
          }
          group.dispose(); group.dispose();
          assert.ok([...disposed.values()].every(count => count === 1));
        } finally { group.dispose(); }
      }
    } finally { geometry.dispose(); }
  }
});
