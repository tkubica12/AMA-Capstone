import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { containerTerminalSite } from '../src/container-terminal-site.mjs';
import { portBuildings } from '../src/port-buildings.mjs';
import { harborSilos } from '../src/harbor-silos.mjs';
import { containerCranes } from '../src/container-cranes.mjs';
import { cargoContainers } from '../src/cargo-containers.mjs';
import { PORT_PROFILE as LIVE_TANGIER } from '../src/port-profile-tangier.mjs';
import { PORT_PROFILE as LIVE_BARCELONA } from '../src/port-profile-barcelona.mjs';
import { PORT_PROFILE as SINES } from '../src/port-profile-sines.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const EPSILON = 2e-6;
const meshes = group => { const result = []; group.traverse(node => { if (node.isMesh) result.push(node); }); return result; };
const resources = group => new Set(meshes(group).flatMap(mesh => [mesh.geometry, mesh.material]));
const dispose = group => { meshes(group).forEach(mesh => mesh.dispose()); resources(group).forEach(resource => resource.dispose()); };
const near = (a, b, label = '') => assert.ok(Math.abs(a - b) < EPSILON, `${label}: ${a} != ${b}`);
const nearVector = (actual, expected) => actual.forEach((value, index) => near(value, expected[index]));
const child = (group, family) => group.children.find(node => node.userData.assetFamily === `${family}-v1`);
const costs = group => ({
  drawObjects: meshes(group).length,
  triangles: meshes(group).reduce((sum, mesh) =>
    sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * mesh.count, 0),
});
const freeze = value => {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};
// Frozen v1 controls must not follow concurrent edits to the live recipe modules.
const TANGIER = freeze({
  schemaVersion: 1, portId: 'port-tangier', kind: 'container',
  identity: 'Illustrative paired loading sheds with a low, broken container-yard rhythm',
  palette: { wall: '#b5b2a4', roof: '#6b7b7c', metal: '#53686d', accent: '#957d60' },
  container: {
    siloHeights: [.84, .72, .66], stackHeights: [1, 2, 2, 1, 2, 1],
    stackColors: ['#667e80', '#667e80', '#957d60', '#7b8983', '#667e80', '#7b8983'],
    buildingId: 'port-tangier',
  },
});
const BARCELONA = freeze({
  schemaVersion: 1, portId: 'port-barcelona', kind: 'container',
  identity: 'Illustrative Barcelona ordered sawtooth transit yard',
  palette: { wall: '#b8b6aa', roof: '#6b7c82', metal: '#4e626c', accent: '#9b8064' },
  container: {
    siloHeights: [.65, .65, .65], stackHeights: [1, 2, 1, 2, 1, 2],
    stackColors: ['#687c82', '#899592', '#687c82', '#899592', '#687c82', '#899592'],
    buildingId: 'port-barcelona',
  },
});
const revised = (mutate, source = TANGIER) => { const value = structuredClone(source); mutate(value); return freeze(value); };
const V2_BARCELONA = revised(profile => {
  profile.schemaVersion = 2;
  profile.container.stackHeights = [2, 3, 2, 3, 2, 3];
  profile.container.layout = {
    stacks: [[-1.05, .04], [-.55, .1], [-.25, .1], [.25, .1], [.55, .1], [1.05, .04]],
    craneXs: [-1.05, 1.05],
  };
}, BARCELONA);
const V2_TANGIER = revised(profile => {
  profile.schemaVersion = 2;
  profile.container.stackHeights = [3, 2, 2, 1, 2, 3];
  profile.container.layout = {
    stacks: [[-.9, .05], [-.45, .1], [-.15, .06], [.15, .13], [.45, .09], [.9, .02]],
    craneXs: [-.9, .9],
  };
});
const PROFILES = [TANGIER, BARCELONA];
const V2_PROFILES = [V2_TANGIER, V2_BARCELONA,
  revised(profile => { profile.container.stackHeights = [3, 3, 3, 2, 3, 3]; }, V2_BARCELONA)];
const LIVE_PROFILES = [LIVE_TANGIER, LIVE_BARCELONA];
const ALL_PROFILES = [...PROFILES, ...V2_PROFILES, ...LIVE_PROFILES];
const stackPosition = (profile, index) => profile.schemaVersion >= 2
  ? profile.container.layout.stacks[index] : [-1.3 + index * .44, .05];
const craneXs = profile => profile.schemaVersion >= 2 ? profile.container.layout.craneXs : [-.95, .95];

function actualInstances(group) {
  group.updateMatrixWorld(true);
  const result = [];
  for (const mesh of meshes(group)) {
    assert.ok(mesh.isInstancedMesh);
    const position = mesh.geometry.attributes.position, normal = mesh.geometry.attributes.normal;
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    if (mesh.instanceColor) assert.ok(mesh.instanceColor.array.every(Number.isFinite));
    const indices = mesh.geometry.index?.array ?? Array.from({ length: position.count }, (_, index) => index);
    assert.equal(indices.length % 3, 0);
    assert.ok(indices.every(index => Number.isInteger(index) && index >= 0 && index < position.count));
    for (let index = 0; index < normal.count; index++)
      near(new THREE.Vector3().fromBufferAttribute(normal, index).length(), 1);
    for (let index = 0; index < indices.length; index += 3) {
      const triangle = new THREE.Triangle(...Array.from(indices.slice(index, index + 3),
        vertex => new THREE.Vector3().fromBufferAttribute(position, vertex)));
      assert.ok(triangle.getArea() > 0, `${mesh.name}: degenerate source triangle`);
    }
    for (let instance = 0; instance < mesh.count; instance++) {
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(instance, matrix); matrix.premultiply(mesh.matrixWorld);
      assert.ok(matrix.determinant() > 0);
      const bounds = new THREE.Box3();
      for (let vertex = 0; vertex < position.count; vertex++)
        bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, vertex).applyMatrix4(matrix));
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const axes = [0, 1, 2].map(axis => new THREE.Vector3().setFromMatrixColumn(matrix, axis));
      const localSize = mesh.geometry.boundingBox.getSize(new THREE.Vector3()).toArray();
      const orientedBounds = {
        center: mesh.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(matrix),
        halfSize: axes.map((axis, index) => localSize[index] * axis.length() / 2),
        axes: axes.map(axis => axis.normalize()),
      };
      result.push({ mesh, instance, bounds, orientedBounds, ...mesh.userData.parts?.[instance],
        fixtureIndex: mesh.userData.fixtureIndices?.[instance] ?? mesh.userData.parts?.[instance]?.fixtureIndex });
    }
  }
  return result;
}

const union = records => records.reduce((bounds, record) => bounds.union(record.bounds), new THREE.Box3());
const contains = (bounds, point) => bounds.clone().expandByScalar(EPSILON).containsPoint(new THREE.Vector3(...point));
const fixtureBoxes = (group, count) => {
  const instances = actualInstances(group);
  return Array.from({ length: count }, (_, fixtureIndex) =>
    union(instances.filter(record => record.fixtureIndex === fixtureIndex)));
};
const separation = (a, b, axes = ['x', 'y', 'z']) =>
  Math.max(...axes.map(axis => Math.max(a.min[axis] - b.max[axis], b.min[axis] - a.max[axis])));

// A gantry knee's AABB includes empty space below its inclined beam. Use all
// fifteen box separating axes before calling that space a stack collision.
function orientedSeparation(bounds, part) {
  const a = {
    center: bounds.getCenter(new THREE.Vector3()),
    halfSize: bounds.getSize(new THREE.Vector3()).multiplyScalar(.5).toArray(),
    axes: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
  }, b = part.orientedBounds, delta = b.center.clone().sub(a.center);
  const axes = [...a.axes, ...b.axes, ...a.axes.flatMap(x => b.axes.map(y => x.clone().cross(y)))];
  return Math.max(...axes.filter(axis => axis.lengthSq() > 1e-12).map(axis => {
    const normal = axis.clone().normalize();
    const radius = box => box.axes.reduce((sum, direction, index) =>
      sum + Math.abs(normal.dot(direction)) * box.halfSize[index], 0);
    return Math.abs(delta.dot(normal)) - radius(a) - radius(b);
  }));
}

function siteClearances(group) {
  const cargo = child(group, 'cargo-containers'), cranes = child(group, 'container-cranes');
  const cargoParts = actualInstances(cargo), craneParts = actualInstances(cranes);
  const buildings = actualInstances(child(group, 'port-buildings'));
  const silos = fixtureBoxes(child(group, 'harbor-silos'), group.userData.fixtures.silos.length);
  const columns = group.userData.columns.map(column =>
    union(cargoParts.filter(part => column.fixtureIndices.includes(part.fixtureIndex))));
  const minimum = { stackGap: Infinity, stackRail: Infinity, stackCrane: Infinity,
    stackBuilding: Infinity, stackSilo: Infinity, craneBuilding: Infinity, craneSilo: Infinity, craneCrane: Infinity };
  const check = (key, a, b, label, axes, oriented) => {
    const gap = oriented ? orientedSeparation(a, oriented) : separation(a, b, axes);
    minimum[key] = Math.min(minimum[key], gap);
    assert.ok(gap > EPSILON, `${group.name}: ${label} collision or contact (${gap})`);
  };
  for (const [index, column] of columns.entries()) {
    for (let other = index + 1; other < columns.length; other++) {
      const gap = separation(column, columns[other], ['x', 'z']);
      minimum.stackGap = Math.min(minimum.stackGap, gap);
      assert.ok(gap >= .06 - EPSILON, `${group.name}: actual stack ${index}/${other} gap ${gap} < .06`);
    }
    for (const part of craneParts)
      check(part.role.startsWith('running-') ? 'stackRail' : 'stackCrane', column, part.bounds,
        `stack ${index} / crane ${part.fixtureIndex} ${part.id}`,
        part.role.startsWith('running-') ? ['x', 'z'] : undefined,
        part.role.startsWith('running-') ? undefined : part);
    for (const part of buildings)
      check('stackBuilding', column, part.bounds, `stack ${index} / building ${part.id ?? part.fixtureIndex}`);
    for (const [silo, bounds] of silos.entries()) check('stackSilo', column, bounds, `stack ${index} / silo ${silo}`);
  }
  for (const part of craneParts) {
    for (const building of buildings)
      check('craneBuilding', building.bounds, part.bounds, `crane ${part.id} / building ${building.id ?? building.fixtureIndex}`,
        undefined, part);
    for (const [silo, bounds] of silos.entries())
      check('craneSilo', bounds, part.bounds, `crane ${part.id} / silo ${silo}`, undefined, part);
  }
  if (group.userData.fixtures.cranes.length === 2)
    check('craneCrane', union(craneParts.filter(part => part.fixtureIndex === 0)),
      union(craneParts.filter(part => part.fixtureIndex === 1)), 'crane 0 / crane 1');
  return minimum;
}

function renderData(group) {
  return meshes(group).map(mesh => ({
    name: mesh.name, type: mesh.geometry.type, parts: mesh.userData, count: mesh.count,
    attributes: Object.fromEntries(Object.entries(mesh.geometry.attributes).map(([name, attribute]) => [name, [...attribute.array]])),
    index: mesh.geometry.index ? [...mesh.geometry.index.array] : null,
    matrix: [...mesh.instanceMatrix.array], colors: mesh.instanceColor ? [...mesh.instanceColor.array] : null,
    material: { name: mesh.material.name, color: mesh.material.color.getHexString(),
      roughness: mesh.material.roughness, metalness: mesh.material.metalness,
      transparent: mesh.material.transparent, opacity: mesh.material.opacity, depthWrite: mesh.material.depthWrite,
      polygonOffset: mesh.material.polygonOffset, polygonOffsetFactor: mesh.material.polygonOffsetFactor },
  }));
}

test('frozen v1 controls preserve their original exact family identity, geometry bounds and costs in both tiers', () => {
  const expected = {
    'port-tangier': [{ drawObjects: 28, triangles: 13768 }, { drawObjects: 30, triangles: 21400 }],
    'port-barcelona': [{ drawObjects: 23, triangles: 13876 }, { drawObjects: 25, triangles: 21784 }],
  };
  for (const profile of PROFILES) for (const detail of [false, true]) {
    const before = JSON.stringify(profile), group = containerTerminalSite(THREE, profile, { detail });
    assert.ok(group.isGroup);
    assert.deepEqual(group.position.toArray(), [0, 0, 0]); assert.deepEqual(group.scale.toArray(), [1, 1, 1]);
    assert.equal(group.userData.assetFamily, 'container-terminal-site-v1');
    assert.deepEqual(group.userData.profile, {
      schemaVersion: 1, portId: profile.portId, kind: 'container', identity: profile.identity,
    });
    assert.equal(group.userData.buildingId, profile.container.buildingId);
    assert.equal(group.userData.illustrative, true);
    assert.equal(group.userData.groundY, .14);
    assert.equal(group.userData.detail, detail);
    assert.equal(group.userData.ownership, 'independent-per-call');
    assert.deepEqual(group.userData.palette, profile.palette);
    assert.deepEqual(group.children.map(node => node.userData.assetFamily),
      ['port-buildings-v1', 'harbor-silos-v1', 'container-cranes-v1', 'cargo-containers-v1']);
    const actual = union(actualInstances(group)), metadata = group.userData.bounds;
    nearVector(actual.min.toArray(), metadata.min); nearVector(actual.max.toArray(), metadata.max);
    near(actual.min.y, .14);
    const retainedEnvelope = new THREE.Box3(new THREE.Vector3(-1.58, .14 - EPSILON, -1.135 - EPSILON),
      new THREE.Vector3(1.58, 1.7175 + EPSILON, 1.52723288 + EPSILON));
    assert.ok(retainedEnvelope.containsBox(actual));
    assert.deepEqual(costs(group), expected[profile.portId][Number(detail)]);
    assert.deepEqual(group.userData.budget, costs(group));
    assert.equal(JSON.stringify(profile), before);
    dispose(group);
  }
});

for (const [label, profiles] of [['independent fixtures', V2_PROFILES], ['live recipes', LIVE_PROFILES]]) {
  test(`v2/v3 ${label} retain real site clearance, authored positions, freight counts, envelope and factory costs`, t => {
    for (const profile of profiles) for (const detail of [false, true]) {
      if (profile.schemaVersion < 2) {
        t.diagnostic(`${profile.portId}: v2 live recipe not yet published; independent v2 fixtures are mandatory`);
        continue;
      }
      const before = JSON.stringify(profile), group = containerTerminalSite(THREE, profile, { detail });
      const cargo = child(group, 'cargo-containers'), cranes = child(group, 'container-cranes');
      const count = profile.container.stackHeights.reduce((sum, height) => sum + height, 0);
      if (profile.schemaVersion === 2)
        assert.ok(count >= 13 && count <= 17, `${profile.portId}: freight count ${count} outside v2 repair target`);
      else assert.equal(count, 10, 'Authorized compact Tangier recipe removes equipment, not supporting contacts');
      assert.equal(cargo.userData.fixtures.length, count);
      assert.equal(group.userData.profile.schemaVersion, profile.schemaVersion);
      assert.deepEqual(group.userData.columns.map(({ position }) => [position[0], position[2]]),
        profile.container.layout.stacks);
      assert.deepEqual(group.userData.fixtures.cranes.map(({ position }) => position[0]), profile.container.layout.craneXs);
      const actual = union(actualInstances(group));
      nearVector(actual.min.toArray(), group.userData.bounds.min);
      nearVector(actual.max.toArray(), group.userData.bounds.max);
      const retainedEnvelope = new THREE.Box3(new THREE.Vector3(-1.58, .14 - EPSILON, -1.135 - EPSILON),
        new THREE.Vector3(1.58, 1.7175 + EPSILON, 1.52723288 + EPSILON));
      assert.ok(retainedEnvelope.containsBox(actual), `${profile.portId}: expanded layout exceeds retained envelope`);
      const clearance = siteClearances(group);
      const measured = costs(group);
      assert.deepEqual(measured, group.userData.budget);
      // Position changes add no geometry/materials. Added freight reuses the same
      // instanced batches; compare at the original thirteen-container reference.
      const referenceProfile = revised(value => {
        value.schemaVersion = 1;
        delete value.container.layout;
        value.container.siloHeights = [.84, .72, .66];
        value.container.stackHeights = [3, 1, 3, 2, 1, 3];
        value.container.stackColors = Array(6).fill('#426f7c');
      }, profile);
      const reference = containerTerminalSite(THREE, referenceProfile, { detail });
      const referenceCost = costs(reference);
      assert.equal(measured.drawObjects, referenceCost.drawObjects);
      if (profile.schemaVersion === 2)
        assert.equal(measured.triangles - referenceCost.triangles, (count - 13) * (detail ? 1092 : 516));
      else assert.ok(measured.triangles < referenceCost.triangles - 4000, 'Fewer real cargo/silo/crane instances lower resource cost');
      assert.ok(measured.triangles < 35000);
      const contacts = {
        groundedStackCorners: profile.container.stackHeights.length * 4,
        stackedCornerPairs: (count - profile.container.stackHeights.length) * 4,
        craneFeetOnRunningStrips: cranes.userData.attachments.reduce((sum, attachment) => sum + attachment.feet.length, 0),
      };
      t.diagnostic(JSON.stringify({ label, portId: profile.portId, detail, count,
        craneXs: profile.container.layout.craneXs, bounds: group.userData.bounds, costs: measured, contacts, clearance }));
      assert.equal(JSON.stringify(profile), before);
      dispose(reference); dispose(group);
    }
  });
}

test('geometry checks distinguish real knee beams from their empty AABB space', () => {
  const group = containerTerminalSite(THREE, V2_TANGIER, { detail: false });
  const crane = actualInstances(child(group, 'container-cranes'))
    .find(part => part.fixtureIndex === 0 && part.id === 'knee--1-0');
  const cargo = actualInstances(child(group, 'cargo-containers'));
  const column = union(cargo.filter(part => group.userData.columns[0].fixtureIndices.includes(part.fixtureIndex)));
  assert.ok(separation(column, crane.bounds) < 0, 'broadphase should expose the former false collision');
  assert.ok(orientedSeparation(column, crane) > EPSILON, 'the actual inclined beam must clear the cargo');
  const inside = new THREE.Box3().setFromCenterAndSize(crane.orientedBounds.center, new THREE.Vector3(.001, .001, .001));
  assert.ok(orientedSeparation(inside, crane) < 0, 'the same test detects actual beam penetration');
  dispose(group);
});

test('schema-valid facade, rail and crane-foot collision probes remain visible, never silently clamped or relocated', () => {
  for (const [position, expected] of [
    [[-1.05, -.32], /stack 0 \/ building/],
    [[-1.28, .04], /stack 0 \/ crane 0 running-/],
    [[-1.18, .04], /stack 0 \/ crane 0 (?:foot|leg)-/],
  ]) for (const detail of [false, true]) {
    const profile = revised(value => { value.container.layout.stacks[0] = position; }, V2_BARCELONA);
    const group = containerTerminalSite(THREE, profile, { detail });
    assert.deepEqual(group.userData.columns[0].position, [position[0], .14, position[1]]);
    assert.throws(() => siteClearances(group), expected);
    dispose(group);
  }
});

test('silos retain actual grounded radii/anchors and consume every authored height, never envelope-only metadata', () => {
  for (const profile of ALL_PROFILES) for (const detail of [false, true]) {
    const group = containerTerminalSite(THREE, profile, { detail }), silos = child(group, 'harbor-silos');
    const actual = fixtureBoxes(silos, profile.container.siloHeights.length);
    for (let index = 0; index < profile.container.siloHeights.length; index++) {
      const x = -.75 + index * .54, height = profile.container.siloHeights[index];
      const expected = { position: [x, .14, -.93], radius: .205, height };
      assert.deepEqual(silos.userData.fixtures[index], expected);
      assert.deepEqual(group.userData.fixtures.silos[index], expected);
      nearVector(actual[index].min.toArray(), [x - .205, .14, -1.135]);
      nearVector(actual[index].max.toArray(), [x + .205, .14 + height, -.725]);
      nearVector(silos.userData.attachments[index].hatchTop, [x, .14 + height, -.93]);
      if (index > 0) near(actual[index].min.x - actual[index - 1].max.x, .13);
    }
    const buildings = union(actualInstances(child(group, 'port-buildings')));
    assert.ok(buildings.min.z - actual[0].max.z > .05, 'silo row remains behind building shells');
    dispose(group);
  }
});

test('each real container box has its specified column color/count/footprint and four supported stack contacts in both tiers', () => {
  const extreme = revised(profile => {
    profile.container.siloHeights = [1.085, .65, .96];
    profile.container.stackHeights = [3, 1, 3, 2, 1, 3];
    profile.container.stackColors = ['#112233', '#223344', '#334455', '#445566', '#556677', '#667788'];
  });
  for (const profile of [...ALL_PROFILES, extreme]) for (const detail of [false, true]) {
    const group = containerTerminalSite(THREE, profile, { detail }), cargo = child(group, 'cargo-containers');
    const count = profile.container.stackHeights.reduce((sum, value) => sum + value, 0);
    assert.equal(cargo.userData.fixtures.length, count);
    assert.equal(group.userData.columns.length, profile.container.stackHeights.length);
    const instances = actualInstances(cargo), boxes = fixtureBoxes(cargo, count), columnBounds = [];
    for (const [index, column] of group.userData.columns.entries()) {
      assert.equal(column.columnIndex, index); assert.equal(column.stackHeight, profile.container.stackHeights[index]);
      assert.equal(column.color, profile.container.stackColors[index]);
      assert.equal(column.fixtureIndices.length, column.stackHeight);
      const [x, z] = stackPosition(profile, index);
      assert.deepEqual(column.position, [x, .14, z]);
      assert.deepEqual([column.width, column.height, column.depth], [.23, .16, .36]);
      const bounds = new THREE.Box3();
      for (const [level, fixtureIndex] of column.fixtureIndices.entries()) {
        const expected = {
          position: [x, .14 + level * .16, z],
          width: .23, height: .16, depth: .36, color: profile.container.stackColors[index],
        };
        assert.deepEqual(cargo.userData.fixtures[fixtureIndex], expected);
        nearVector(boxes[fixtureIndex].min.toArray(), [x - .115, expected.position[1], z - .18]);
        nearVector(boxes[fixtureIndex].max.toArray(), [x + .115, expected.position[1] + .16, z + .18]);
        bounds.union(boxes[fixtureIndex]);
        const castings = instances.filter(part => part.fixtureIndex === fixtureIndex && part.role === 'corner-casting');
        assert.equal(castings.length, 8);
        const attachment = cargo.userData.attachments[fixtureIndex];
        for (const [key, yEnd] of [['bottomCorners', 'min'], ['topCorners', 'max']])
          for (const point of attachment[key]) {
            const supports = castings.filter(part => Math.abs(part.bounds[yEnd].y - point[1]) < EPSILON && contains(part.bounds, point));
            assert.equal(supports.length, 1, `fixture ${fixtureIndex}: actual ${key} casting contact`);
          }
        if (level === 0) for (const point of attachment.bottomCorners) near(point[1], .14);
        else {
          const lowerIndex = column.fixtureIndices[level - 1], lower = cargo.userData.attachments[lowerIndex];
          attachment.bottomCorners.forEach((point, corner) => {
            nearVector(point, lower.topCorners[corner]);
            const supports = instances.filter(part => part.fixtureIndex === lowerIndex && part.role === 'corner-casting' &&
              Math.abs(part.bounds.max.y - point[1]) < EPSILON && contains(part.bounds, point));
            assert.equal(supports.length, 1, 'upper casting rests on a real lower casting');
          });
          near(boxes[lowerIndex].max.y, boxes[fixtureIndex].min.y);
        }
      }
      near(bounds.max.y, .14 + column.stackHeight * .16);
      if (profile.schemaVersion === 1 && index > 0) near(bounds.min.x - columnBounds[index - 1].max.x, .21);
      columnBounds.push(bounds);
    }
    assert.deepEqual(group.userData.columns.flatMap(column => column.fixtureIndices).sort((a, b) => a - b),
      Array.from({ length: count }, (_, index) => index));
    for (const mesh of cargo.children) if (mesh.instanceColor) {
      for (const [instance, { fixtureIndex }] of mesh.userData.parts.entries()) {
        const actual = new THREE.Color(); mesh.getColorAt(instance, actual);
        const expected = new THREE.Color(cargo.userData.fixtures[fixtureIndex].color)
          .multiplyScalar(mesh.material.name === 'cargo-frame' ? .72 : 1);
        nearVector(actual.toArray(), expected.toArray());
      }
    }
    const buildings = union(actualInstances(child(group, 'port-buildings')));
    for (const bounds of columnBounds) {
      if (profile.schemaVersion === 1)
        near(bounds.min.z - buildings.max.z, profile.portId === 'port-barcelona' ? .0395 : .059);
      else assert.ok(bounds.min.z > buildings.max.z + EPSILON, `${profile.portId}: stack clears actual rear facade`);
    }
    assert.ok(costs(group).triangles < 35000);
    dispose(group);
  }
});

test('composition reuses exact factory geometry and crane fixtures, including grounded running strips and load sockets', () => {
  for (const profile of ALL_PROFILES) for (const detail of [false, true]) {
    const group = containerTerminalSite(THREE, profile, { detail });
    const expectedCranes = craneXs(profile).map(x => ({ position: [x, .14, .49] }));
    const direct = [
      portBuildings(THREE, profile.container.buildingId, { detail, palette: profile.palette }),
      harborSilos(THREE, group.userData.fixtures.silos, { detail }),
      containerCranes(THREE, expectedCranes, { detail }),
      cargoContainers(THREE, child(group, 'cargo-containers').userData.fixtures, { detail }),
    ];
    group.children.forEach((part, index) => {
      assert.deepEqual(part.userData, direct[index].userData);
      assert.deepEqual(renderData(part), renderData(direct[index]));
    });
    const cranes = child(group, 'container-cranes'), instances = actualInstances(cranes);
    assert.deepEqual(cranes.userData.fixtures, expectedCranes);
    assert.deepEqual(group.userData.fixtures.cranes, expectedCranes);
    for (const [index, fixture] of expectedCranes.entries()) {
      const attachment = cranes.userData.attachments[index];
      assert.deepEqual(attachment.ground, fixture.position);
      nearVector(attachment.loadPlane, [fixture.position[0], .89, 1.35]);
      const strips = instances.filter(part => part.fixtureIndex === index && part.role === 'running-head');
      assert.equal(strips.length, 2);
      strips.forEach((strip, side) => {
        near(strip.bounds.min.y, .14); near(strip.bounds.max.y, .14);
        near(strip.bounds.min.z, .09); near(strip.bounds.max.z, .73);
        near(strip.bounds.getCenter(new THREE.Vector3()).x, fixture.position[0] + (side ? 1 : -1) * .268);
      });
      for (const foot of attachment.feet) {
        const wheel = instances.find(part => part.fixtureIndex === index && part.id === foot.name);
        near(wheel.bounds.min.y, .14); assert.ok(contains(wheel.bounds, foot.point));
        assert.equal(strips.filter(strip => contains(strip.bounds, foot.point)).length, 1);
      }
    }
    direct.forEach(dispose); dispose(group);
  }
});

test('all profile palette fields reach existing building finishes; factory defaults elsewhere remain unchanged', () => {
  const roles = {
    'port-building-wall': 'wall', 'port-building-roof': 'roof', 'port-building-service': 'accent',
    'port-building-frame': 'metal', 'port-building-sheet': 'metal', 'facade-frame': 'metal', 'facade-steel': 'metal',
  };
  for (const profile of ALL_PROFILES) for (const detail of [false, true]) {
    const group = containerTerminalSite(THREE, profile, { detail }), seen = new Set();
    for (const mesh of meshes(child(group, 'port-buildings'))) if (roles[mesh.material.name]) {
      const role = roles[mesh.material.name]; seen.add(role);
      assert.equal(mesh.material.color.getHexString(), profile.palette[role].slice(1));
    }
    assert.deepEqual([...seen].sort(), ['accent', 'metal', 'roof', 'wall']);
    dispose(group);
  }
});

test('retained running strips clear actual container parts despite overlapping plan-view envelopes', () => {
  for (const profile of PROFILES) for (const detail of [false, true]) {
    const group = containerTerminalSite(THREE, profile, { detail });
    const cargo = child(group, 'cargo-containers'), cranes = child(group, 'container-cranes');
    const cargoParts = actualInstances(cargo), craneParts = actualInstances(cranes);
    const columns = fixtureBoxes(cargo, cargo.userData.fixtures.length).slice(0, 6);
    const strips = craneParts.filter(part => part.role === 'running-head');
    const overlaps = [];
    for (const [columnIndex, column] of columns.entries()) for (const strip of strips) {
      if (Math.min(column.max.x, strip.bounds.max.x) - Math.max(column.min.x, strip.bounds.min.x) > EPSILON &&
          Math.min(column.max.z, strip.bounds.max.z) - Math.max(column.min.z, strip.bounds.min.z) > EPSILON)
        overlaps.push([columnIndex, strip.fixtureIndex, strip.id]);
    }
    assert.deepEqual(overlaps, [[0, 0, 'running-head--1']]);
    for (const running of craneParts.filter(part => part.role.startsWith('running-')))
      assert.ok(cargoParts.every(part => !part.bounds.intersectsBox(running.bounds)),
        `${running.id}: retained running surface intersects container geometry`);
    dispose(group);
  }
});

test('both tiers and repeated calls own all allocations independently, including profile metadata and disposal events', () => {
  for (const profile of ALL_PROFILES) for (const detail of [false, true]) {
    const allocated = new Set(), wrapped = { ...THREE };
    for (const name of ['BoxGeometry', 'PlaneGeometry', 'CylinderGeometry', 'BufferGeometry', 'MeshStandardMaterial'])
      wrapped[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const a = containerTerminalSite(wrapped, profile, { detail }), b = containerTerminalSite(THREE, profile, { detail });
    assert.deepEqual(resources(a), allocated);
    assert.ok([...resources(a)].every(resource => !resources(b).has(resource)));
    assert.deepEqual(a.userData, b.userData);
    const before = renderData(b), input = JSON.stringify(profile), eventsA = [], eventsB = [];
    for (const [group, events] of [[a, eventsA], [b, eventsB]])
      for (const resource of [...resources(group), ...meshes(group)]) resource.addEventListener('dispose', () => events.push(resource));
    a.userData.profile.identity = 'changed';
    a.userData.fixtures.silos[0].position[0] = 50;
    a.userData.columns[0].fixtureIndices.push(50);
    a.userData.columns[0].position[0] = 50;
    a.userData.palette.wall = '#000000';
    meshes(a)[0].material.color.set('#000000');
    assert.equal(b.userData.profile.identity, profile.identity);
    assert.equal(b.userData.fixtures.silos[0].position[0], -.75);
    const [x, z] = stackPosition(profile, 0);
    assert.equal(b.userData.columns[0].position[0], x);
    assert.deepEqual(child(a, 'cargo-containers').userData.fixtures[0].position, [x, .14, z]);
    assert.equal(JSON.stringify(profile), input);
    dispose(a);
    assert.equal(eventsA.length, resources(a).size + meshes(a).length);
    assert.equal(new Set(eventsA).size, eventsA.length);
    assert.equal(eventsB.length, 0);
    assert.deepEqual(renderData(b), before);
    actualInstances(b); dispose(b);
    assert.equal(eventsB.length, resources(b).size + meshes(b).length);
    assert.equal(new Set(eventsB).size, eventsB.length);
  }
});

test('default tier equals explicit detail and arbitrary parent placement leaves local fixtures untouched', () => {
  const a = containerTerminalSite(THREE, TANGIER), b = containerTerminalSite(THREE, TANGIER, { detail: true });
  assert.deepEqual(a.userData, b.userData); assert.deepEqual(renderData(a), renderData(b));
  const before = structuredClone(a.userData), parent = new THREE.Group();
  parent.position.set(7, .055, -3); parent.rotation.y = .63; parent.scale.setScalar(.8); parent.add(a);
  parent.updateMatrixWorld(true);
  const cargo = child(a, 'cargo-containers'), records = actualInstances(cargo);
  const bottom = cargo.userData.attachments[0].bottomCorners;
  for (const point of bottom) {
    const world = new THREE.Vector3(...point).applyMatrix4(a.matrixWorld);
    assert.ok(records.some(record => record.fixtureIndex === 0 && record.role === 'corner-casting' && contains(record.bounds, world.toArray())));
    near(world.y, .055 + .14 * .8);
  }
  assert.deepEqual(a.userData, before);
  dispose(a); dispose(b);
});

test('invalid shared profiles, options and constructors reject before any THREE allocation', () => {
  const names = ['Group', 'Object3D', 'Matrix4', 'Matrix3', 'Quaternion', 'Vector3', 'Box3', 'Color',
    'BufferGeometry', 'Float32BufferAttribute', 'BoxGeometry', 'PlaneGeometry', 'CylinderGeometry',
    'MeshStandardMaterial', 'InstancedMesh'];
  const guarded = { ...THREE };
  for (const name of names) guarded[name] = class { constructor() { assert.fail(`allocated ${name} before validation`); } };
  const invalid = [
    undefined, null, {}, SINES, structuredClone(TANGIER),
    revised(profile => { profile.portId = 'port-unknown'; }),
    revised(profile => { profile.kind = 'bulk'; }),
    revised(profile => { profile.identity = ''; }),
    revised(profile => { profile.extra = true; }),
    revised(profile => { profile.palette.wall = 'red'; }),
    revised(profile => { delete profile.palette.metal; }),
    revised(profile => { profile.container.siloHeights[0] = NaN; }),
    revised(profile => { profile.container.siloHeights[1] = 1.086; }),
    revised(profile => { profile.container.siloHeights[2] = .649; }),
    revised(profile => { profile.container.stackHeights[0] = 0; }),
    revised(profile => { profile.container.stackHeights[1] = 4; }),
    revised(profile => { profile.container.stackHeights[2] = 1.5; }),
    revised(profile => { delete profile.container.stackHeights[3]; }),
    revised(profile => { profile.container.stackHeights.push(1); }),
    revised(profile => { profile.container.stackColors[4] = '#123'; }),
    revised(profile => { profile.container.stackColors.pop(); }),
    revised(profile => { profile.container.buildingId = 'port-barcelona'; }),
    revised(profile => { profile.schemaVersion = 2; }),
    revised(profile => { profile.schemaVersion = 4; }, V2_TANGIER),
    revised(profile => { delete profile.container.layout; }, V2_TANGIER),
    revised(profile => { profile.container.layout.extra = 1; }, V2_TANGIER),
    revised(profile => { profile.container.layout.stacks.pop(); }, V2_TANGIER),
    revised(profile => { profile.container.layout.stacks[0] = [-1.301, .05]; }, V2_TANGIER),
    revised(profile => { profile.container.layout.stacks[5] = [1.101, .05]; }, V2_TANGIER),
    revised(profile => { profile.container.layout.stacks[0][1] = -.321; }, V2_TANGIER),
    revised(profile => { profile.container.layout.stacks[0][1] = .161; }, V2_TANGIER),
    revised(profile => { profile.container.layout.stacks[0][0] = NaN; }, V2_TANGIER),
    revised(profile => { profile.container.layout.stacks[0].push(0); }, V2_TANGIER),
    revised(profile => { profile.container.layout.stacks[1] = [...profile.container.layout.stacks[0]]; }, V2_TANGIER),
    revised(profile => { profile.container.layout.stacks[1] = [-.611, .05]; }, V2_TANGIER),
    revised(profile => { profile.container.layout.craneXs = [.9, -.9]; }, V2_TANGIER),
    revised(profile => { profile.container.layout.craneXs = [-.5, .84]; }, V2_TANGIER),
    revised(profile => { profile.container.layout.craneXs[0] = -1.101; }, V2_TANGIER),
    revised(profile => { profile.container.layout.craneXs[1] = 1.101; }, V2_TANGIER),
    revised(profile => { profile.container.layout.craneXs[0] = Infinity; }, V2_TANGIER),
    revised(profile => { profile.container.layout.craneXs.push(0); }, V2_TANGIER),
  ];
  for (const profile of invalid) assert.throws(() => containerTerminalSite(guarded, profile), error => error instanceof TypeError || error instanceof RangeError);
  for (const options of [null, false, [], 'detail', { detail: null }, { detail: 'yes' }, { detail: 1 }])
    assert.throws(() => containerTerminalSite(guarded, TANGIER, options), /options|detail/);
  for (const namespace of [undefined, null, {}, ...names.map(name => ({ ...guarded, [name]: null }))])
    assert.throws(() => containerTerminalSite(namespace, TANGIER), /THREE/);
});
