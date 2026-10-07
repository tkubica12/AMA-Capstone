import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as profileModule from '../src/port-profile-tangier.mjs';
import { validatePortProfile } from '../src/port-profile-contract.mjs';
import { cargoContainers } from '../src/cargo-containers.mjs';
import { containerCranes } from '../src/container-cranes.mjs';
import { harborSilos } from '../src/harbor-silos.mjs';
import { portBuildings } from '../src/port-buildings.mjs';
import { portLandmarks } from '../src/port-landmarks.mjs';

const { PORT_PROFILE } = profileModule;
const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const EPSILON = 2e-6;
const keys = value => Object.keys(value).sort();

function visitData(value, path, visitor) {
  if (value && typeof value === 'object') {
    visitor(value, path);
    for (const [key, child] of Object.entries(value)) visitData(child, `${path}.${key}`, visitor);
  } else {
    assert.ok(['string', 'number'].includes(typeof value), `${path}: non-data leaf`);
    if (typeof value === 'number') assert.ok(Number.isFinite(value), `${path}: nonfinite number`);
  }
}

function dispose(group) {
  const resources = new Set();
  group.traverse(object => {
    if (!object.isMesh) return;
    resources.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) resources.add(material);
    if (object.isInstancedMesh) object.dispose();
  });
  for (const resource of resources) resource.dispose();
}

function partBounds(group) {
  const result = [], local = new THREE.Matrix4();
  const add = (object, matrix, index) => result.push({
    id: `${object.name}${index === undefined ? '' : `[${index}]`}`,
    part: object.userData.parts?.[index],
    box: object.geometry.boundingBox.clone().applyMatrix4(matrix),
    localBox: object.geometry.boundingBox.clone(), matrix,
  });
  group.updateMatrixWorld(true);
  group.traverse(object => {
    if (!object.isMesh) return;
    object.geometry.computeBoundingBox();
    if (object.isInstancedMesh) {
      for (let index = 0; index < object.count; index++) {
        object.getMatrixAt(index, local);
        add(object, new THREE.Matrix4().multiplyMatrices(object.matrixWorld, local), index);
      }
    } else add(object, object.matrixWorld.clone());
  });
  return result;
}

function overlapsPart(volume, { box, localBox, matrix }) {
  if (!['x', 'y', 'z'].every(axis =>
    Math.min(volume.max[axis], box.max[axis]) - Math.max(volume.min[axis], box.min[axis]) > EPSILON)) return false;
  // A world AABB falsely fills the air below inclined crane knees. Test their
  // transformed local bounding faces instead, conservatively enclosing each part.
  const inner = volume.clone().expandByScalar(-EPSILON);
  if (localBox.containsPoint(inner.getCenter(new THREE.Vector3()).applyMatrix4(matrix.clone().invert()))) return true;
  const vertices = [localBox.min.x, localBox.max.x].flatMap(x =>
    [localBox.min.y, localBox.max.y].flatMap(y =>
      [localBox.min.z, localBox.max.z].map(z => new THREE.Vector3(x, y, z).applyMatrix4(matrix))));
  return [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
    .some(([a, b, c, d]) =>
      inner.intersectsTriangle(new THREE.Triangle(vertices[a], vertices[b], vertices[c])) ||
      inner.intersectsTriangle(new THREE.Triangle(vertices[a], vertices[c], vertices[d])));
}

test('clearance probe catches real overlap without treating inclined-part air as solid', () => {
  const localBox = new THREE.Box3(new THREE.Vector3(-.05, -.5, -.05), new THREE.Vector3(.05, .5, .05));
  const matrix = new THREE.Matrix4().makeRotationZ(Math.PI / 4);
  const part = { localBox, matrix, box: localBox.clone().applyMatrix4(matrix) };
  const cube = (x, y) => new THREE.Box3(
    new THREE.Vector3(x - .02, y - .02, -.02), new THREE.Vector3(x + .02, y + .02, .02));
  assert.equal(overlapsPart(cube(0, 0), part), true);
  assert.equal(overlapsPart(cube(-.30, .30), part), true);
  assert.equal(part.box.containsBox(cube(.30, .30)), true);
  assert.equal(overlapsPart(cube(.30, .30), part), false);
  assert.equal(overlapsPart(cube(1, 1), part), false);
});

test('exports only the exact container profile schema and preserves Tangier building ownership', () => {
  assert.deepEqual(keys(profileModule), ['PORT_PROFILE']);
  assert.deepEqual(keys(PORT_PROFILE), ['container', 'identity', 'kind', 'palette', 'portId', 'schemaVersion']);
  assert.equal(PORT_PROFILE.schemaVersion, 2);
  assert.equal(PORT_PROFILE.portId, 'port-tangier');
  assert.equal(PORT_PROFILE.kind, 'container');
  assert.equal(PORT_PROFILE.container.buildingId, PORT_PROFILE.portId);
  assert.deepEqual(keys(PORT_PROFILE.palette), ['accent', 'metal', 'roof', 'wall']);
  assert.deepEqual(keys(PORT_PROFILE.container), ['buildingId', 'layout', 'siloHeights', 'stackColors', 'stackHeights']);
  assert.deepEqual(keys(PORT_PROFILE.container.layout), ['craneXs', 'stacks']);
  assert.equal(PORT_PROFILE.identity,
    'Illustrative stepped loading sheds behind asymmetric freight banks and closely paired cranes');
  assert.ok(PORT_PROFILE.identity.length < 120);
  assert.equal(PORT_PROFILE.container.siloHeights.length, 3);
  assert.equal(PORT_PROFILE.container.stackHeights.length, 6);
  assert.equal(PORT_PROFILE.container.stackColors.length, 6);
  assert.equal(PORT_PROFILE.container.layout.stacks.length, 6);
  assert.equal(PORT_PROFILE.container.layout.craneXs.length, 2);
  assert.equal(validatePortProfile(PORT_PROFILE), PORT_PROFILE);
});

test('every node is frozen, plain, dense, finite JSON data without getters or hidden settings', () => {
  visitData(PORT_PROFILE, 'PORT_PROFILE', (value, path) => {
    assert.equal(Object.getPrototypeOf(value), Array.isArray(value) ? Array.prototype : Object.prototype, path);
    assert.ok(Object.isFrozen(value), path);
    assert.equal(Object.getOwnPropertySymbols(value).length, 0, path);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    assert.deepEqual(Object.keys(descriptors).filter(key => key !== 'length').sort(), keys(value), path);
    for (const descriptor of Object.values(descriptors)) {
      assert.ok(Object.hasOwn(descriptor, 'value'), `${path}: accessor`);
      assert.equal(descriptor.writable, false, path);
      assert.equal(descriptor.configurable, false, path);
    }
    if (Array.isArray(value)) {
      assert.equal(Object.keys(value).length, value.length, `${path}: sparse or augmented array`);
      for (let index = 0; index < value.length; index++) assert.ok(Object.hasOwn(value, index), path);
    }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(PORT_PROFILE)), PORT_PROFILE);
  assert.deepEqual(structuredClone(PORT_PROFILE), PORT_PROFILE);
});

test('mutation attempts fail at every object and array depth without changing exported data', () => {
  const before = JSON.stringify(PORT_PROFILE);
  visitData(PORT_PROFILE, 'PORT_PROFILE', (value, path) => {
    assert.throws(() => { value.unapprovedSetting = true; }, TypeError, path);
    assert.throws(() => Object.defineProperty(value, 'unapprovedSetting', { value: true }), TypeError, path);
    for (const key of Object.keys(value)) {
      assert.throws(() => { value[key] = null; }, TypeError, `${path}.${key}`);
      assert.throws(() => { delete value[key]; }, TypeError, `${path}.${key}`);
    }
    if (Array.isArray(value)) {
      assert.throws(() => value.push(value[0]), TypeError, path);
      assert.throws(() => value.reverse(), TypeError, path);
      assert.throws(() => value.splice(0, 1), TypeError, path);
    }
  });
  const clone = structuredClone(PORT_PROFILE);
  clone.palette.wall = '#ffffff';
  clone.container.siloHeights[0] = 100;
  clone.container.stackHeights[0] = 1;
  clone.container.stackColors[0] = '#ff0000';
  clone.container.layout.stacks[0][0] = 100;
  clone.container.layout.craneXs[0] = 100;
  assert.equal(JSON.stringify(PORT_PROFILE), before);
});

test('thirteen containers retain unequal banks with only the western gantry bay above the shed eaves', () => {
  const { siloHeights, stackHeights, layout: { stacks } } = PORT_PROFILE.container;
  assert.deepEqual(siloHeights, [.84, .72, .66]);
  assert.deepEqual(stackHeights, [2, 3, 2, 2, 2, 2]);
  for (const height of siloHeights) assert.ok(Number.isFinite(height) && height >= .65 && height <= 1.085);
  for (const count of stackHeights) assert.ok(Number.isInteger(count) && count >= 1 && count <= 3);
  assert.ok(siloHeights[0] > siloHeights[1] && siloHeights[1] > siloHeights[2]);
  assert.ok(Math.max(...siloHeights) - Math.min(...siloHeights) >= .15);
  assert.ok(.14 + Math.max(...siloHeights) < 1.14, 'silo hatch tops stay below the lighthouse gallery');
  const total = stackHeights.reduce((sum, height) => sum + height, 0);
  assert.equal(total, 13);
  assert.ok(total >= 13 && total <= 17, 'substantial freight mass, not the rejected nine low boxes');
  assert.equal(stackHeights.filter(height => height === 1).length, 0);
  assert.equal(stackHeights.filter(height => height === 2).length, 5);
  assert.equal(stackHeights.filter(height => height === 3).length, 1);
  assert.notDeepEqual(stackHeights, [...stackHeights].reverse(), 'not a mirrored transit-yard pattern');
  assert.notDeepEqual(stackHeights.slice(0, 3), stackHeights.slice(3), 'not a repeated three-column pattern');
  assert.equal(stacks.filter(([x]) => x < 0).length, 4, 'unequal four/two banks rather than ordered three/three');
  assert.equal(stackHeights.slice(0, 4).reduce((sum, height) => sum + height), 9);
  assert.equal(stackHeights.slice(4).reduce((sum, height) => sum + height), 4);
  assert.ok(.14 + stackHeights[3] * .16 < .47, 'central column stays below the lower shed eave');
  for (const [index, count] of stackHeights.entries()) {
    if (index === 1) {
      assert.equal(stacks[index][0], PORT_PROFILE.container.layout.craneXs[0],
        'the one tall column is centered inside the western gantry, not beside its supports');
    } else assert.ok(.14 + count * .16 < .47, 'outer freight stays below both shed eaves');
  }
});

test('layout has exact finite bounded coordinates, staggered banks, a real aisle and closely paired cranes', () => {
  const { stacks, craneXs } = PORT_PROFILE.container.layout;
  assert.deepEqual(stacks, [[-1.30, .14], [-.80, .16], [-.35, .14], [-.02, .16], [.65, .14], [1.10, .16]]);
  assert.deepEqual(craneXs, [-.80, .65]);
  for (const [index, center] of stacks.entries()) {
    assert.equal(center.length, 2);
    const [x, z] = center;
    assert.ok(Number.isFinite(x) && x >= -1.30 && x <= 1.10);
    assert.ok(Number.isFinite(z) && z >= -.32 && z <= .16);
    for (const other of stacks.slice(index + 1)) {
      const dx = Math.abs(x - other[0]), dz = Math.abs(z - other[1]);
      assert.ok(dx >= .29 || dz >= .42, `columns ${index} and ${stacks.indexOf(other)} overlap their clearance`);
      assert.ok(dx - .23 >= .06 || dz - .36 >= .06, 'the .23 x .36 footprints retain a real .06 gap');
    }
  }
  assert.equal(new Set(stacks.map(([, z]) => z)).size, 2, 'two shallow loading lines rather than six competing offsets');
  assert.ok(stacks.every(([, z]) => z - .18 >= -.04 - EPSILON),
    'all freight moves forward from the shed frontage, not only its taller columns');
  for (const x of craneXs) assert.ok(Number.isFinite(x) && x >= -1.10 && x <= 1.10);
  assert.ok(craneXs[0] < craneXs[1]);
  assert.ok(craneXs[1] - craneXs[0] >= 1.35);
  assert.ok(craneXs[1] - craneXs[0] < 1.50, 'closer than the previous 1.90 crane rhythm');
  const bankGap = stacks[4][0] - stacks[3][0] - .23;
  assert.ok(Math.abs(bankGap - .44) < EPSILON, 'wide operational break between unequal freight banks');
  assert.ok(stacks[1][1] > stacks[0][1] && stacks[2][1] < stacks[1][1] && stacks[3][1] > stacks[2][1]);
});

test('freight uses three repeated contrasting finishes while preserving the building palette', () => {
  const { palette, container: { stackColors } } = PORT_PROFILE;
  assert.deepEqual(palette, { wall: '#b5b2a4', roof: '#6b7b7c', metal: '#53686d', accent: '#957d60' });
  assert.deepEqual(stackColors, ['#426f7c', '#b07a49', '#426f7c', '#c3bba4', '#b07a49', '#c3bba4']);
  for (const color of [...Object.values(palette), ...stackColors]) {
    assert.match(color, /^#[0-9a-f]{6}$/);
    const channels = color.slice(1).match(/../g).map(value => Number.parseInt(value, 16));
    assert.ok(Math.max(...channels) - Math.min(...channels) <= 110, `${color}: excessive chroma`);
    assert.ok(Math.min(...channels) >= 64 && Math.max(...channels) <= 200, `${color}: extreme value`);
  }
  assert.equal(new Set(stackColors).size, 3);
  const unique = [...new Set(stackColors)];
  for (const color of unique) assert.equal(stackColors.filter(value => value === color).length, 2);
  const luma = color => color.slice(1).match(/../g).map(value => Number.parseInt(value, 16))
    .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  for (const [index, color] of unique.entries()) for (const other of unique.slice(index + 1))
    assert.ok(Math.abs(luma(color) - luma(other)) > 25, 'freight finishes separate in value as well as hue');
});

test('v2 recipe clears real CPU parts and preserves rear identity, support and crane interfaces in both detail tiers', () => {
  // Direct factory adaptation verifies this recipe independently of the parallel
  // shared-consumer changes; it is not integrated render or visibility approval.
  const { siloHeights, stackHeights, stackColors, buildingId, layout } = PORT_PROFILE.container;
  const siloFixtures = siloHeights.map((height, index) => ({
    position: [-.75 + index * .54, .14, -.93], radius: .205, height,
  }));
  const cargoFixtures = stackHeights.flatMap((count, column) => Array.from({ length: count }, (_, level) => ({
    position: [layout.stacks[column][0], .14 + level * .16, layout.stacks[column][1]],
    width: .23, height: .16, depth: .36, color: stackColors[column],
  })));
  const craneFixtures = layout.craneXs.map(x => ({ position: [x, .14, .49] }));
  for (const detail of [false, true]) {
    const groups = [];
    try {
      const silos = harborSilos(THREE, siloFixtures, { detail }); groups.push(silos);
      const cargo = cargoContainers(THREE, cargoFixtures, { detail }); groups.push(cargo);
      const cranes = containerCranes(THREE, craneFixtures, { detail }); groups.push(cranes);
      const buildings = portBuildings(THREE, buildingId, { detail, palette: PORT_PROFILE.palette }); groups.push(buildings);
      const lighthouse = portLandmarks(THREE, PORT_PROFILE.portId, { detail }); groups.push(lighthouse);
      assert.equal(buildings.userData.siteProfile.roofForm, 'paired-mono-pitch-with-stepped-service-head');
      assert.equal(buildings.userData.siteProfile.id, 'tangier-stepped-loading-sheds');
      assert.equal(buildings.userData.portId, 'port-tangier');
      assert.equal(lighthouse.userData.siteProfile.form, 'square-masonry-lighthouse');
      const bounds = group => new THREE.Box3().setFromObject(group);
      for (const group of groups) {
        const box = bounds(group);
        assert.ok([...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite));
        group.traverse(object => {
          if (!object.isMesh) return;
          assert.ok(object.geometry.attributes.position.array.every(Number.isFinite));
          if (object.isInstancedMesh) assert.ok(object.instanceMatrix.array.every(Number.isFinite));
        });
      }
      const siloBounds = bounds(silos), cargoBounds = bounds(cargo);
      for (const [index, attachment] of silos.userData.attachments.entries()) {
        assert.ok(attachment.ground.every((value, axis) =>
          Math.abs(value - [-.75 + index * .54, .14, -.93][axis]) < EPSILON));
        assert.ok(Math.abs(attachment.ground[1] - .14) < EPSILON);
        assert.ok(Math.abs(attachment.hatchTop[1] - (.14 + siloHeights[index])) < EPSILON);
        assert.ok(Math.abs(attachment.bounds.min[0] - (siloFixtures[index].position[0] - .205)) < EPSILON);
        assert.ok(Math.abs(attachment.bounds.max[0] - (siloFixtures[index].position[0] + .205)) < EPSILON);
      }
      assert.ok(Math.abs(siloBounds.max.y - .98) < EPSILON);
      assert.ok(Math.abs(siloBounds.min.z - (-.93 - .205)) < EPSILON);
      assert.ok(Math.abs(siloBounds.max.z - (-.93 + .205)) < EPSILON);
      assert.ok(Math.abs(cargoBounds.min.y - .14) < EPSILON);
      assert.ok(Math.abs(cargoBounds.max.y - .62) < EPSILON);
      assert.ok(Math.abs(cargoBounds.min.x - (-1.415)) < EPSILON);
      assert.ok(Math.abs(cargoBounds.max.x - 1.215) < EPSILON);
      assert.ok(Math.abs(cargoBounds.min.z - (-.04)) < EPSILON);
      assert.ok(Math.abs(cargoBounds.max.z - .34) < EPSILON);
      assert.ok(Math.abs(bounds(lighthouse).max.y - 1.49) < EPSILON);
      assert.ok(bounds(lighthouse).min.z < -.95 && bounds(lighthouse).max.z < -.7);
      assert.ok(bounds(lighthouse).min.x > 1.2 && bounds(lighthouse).max.x < 1.7);
      const rearParts = [silos, buildings, lighthouse].flatMap(partBounds);
      const craneParts = partBounds(cranes);
      const runningHeads = craneParts.filter(({ part }) => part?.role === 'running-head');
      assert.equal(runningHeads.length, 4);
      for (const { box, part } of runningHeads) {
        const center = box.getCenter(new THREE.Vector3());
        assert.ok(Math.abs(Math.abs(center.x - layout.craneXs[part.fixtureIndex]) - .268) < EPSILON);
        assert.ok(Math.abs(box.min.y - .14) < EPSILON && Math.abs(box.max.y - .14) < EPSILON);
        assert.ok(Math.abs(box.min.z - .09) < EPSILON && Math.abs(box.max.z - .73) < EPSILON);
      }
      const columns = layout.stacks.map(([x, z], index) => new THREE.Box3(
        new THREE.Vector3(x - .115, .14, z - .18),
        new THREE.Vector3(x + .115, .14 + stackHeights[index] * .16, z + .18)));
      for (const [index, column] of columns.entries()) {
        for (const { box } of partBounds(buildings))
          assert.ok(column.min.z - box.max.z >= .14 - EPSILON,
            `column ${index} needs a real frontage gap, not mere nonintersection`);
        for (const part of [...rearParts, ...craneParts])
          assert.equal(overlapsPart(column, part), false, `column ${index} collides with ${part.id} in detail=${detail}`);
        for (const { box } of runningHeads)
          assert.ok(column.max.x < box.min.x - EPSILON || column.min.x > box.max.x + EPSILON ||
            column.max.z < box.min.z - EPSILON || column.min.z > box.max.z + EPSILON,
          `column ${index} footprint crosses a flush running strip`);
      }
      const aisle = new THREE.Box3(new THREE.Vector3(.11, .14, -.17), new THREE.Vector3(.32, .4, .85));
      for (const part of [...rearParts, ...craneParts, ...partBounds(cargo)])
        assert.equal(overlapsPart(aisle, part), false, `${part.id} obstructs the .21-wide ground-level access aisle`);
      for (const [index, attachment] of cranes.userData.attachments.entries()) {
        const x = layout.craneXs[index];
        assert.deepEqual(attachment.ground, [x, .14, .49]);
        assert.equal(attachment.rotation, 0);
        assert.deepEqual(attachment.spreader, [x, .14 + .79, .49 + .86]);
        assert.deepEqual(attachment.loadPlane, [x, .14 + .75, .49 + .86]);
        for (const { point } of attachment.feet) {
          assert.ok(Math.abs(point[1] - .14) < EPSILON);
          assert.ok(Math.abs(Math.abs(point[0] - x) - .268) < EPSILON);
        }
      }
      let fixtureIndex = 0;
      for (const [column, count] of stackHeights.entries()) {
        for (let level = 0; level < count; level++, fixtureIndex++) {
          const attachment = cargo.userData.attachments[fixtureIndex];
          assert.deepEqual(attachment.ground, [
            layout.stacks[column][0], .14 + level * .16, layout.stacks[column][1],
          ]);
          if (level === 0) assert.equal(attachment.ground[1], .14);
          else {
            const support = cargo.userData.attachments[fixtureIndex - 1];
            assert.ok(attachment.bottomCorners.every((corner, index) =>
              corner.every((value, axis) => Math.abs(value - support.topCorners[index][axis]) < EPSILON)),
            'each upper container bears on the same column');
          }
        }
      }
      assert.equal(fixtureIndex, 13);
    } finally {
      groups.forEach(dispose);
    }
  }
});
