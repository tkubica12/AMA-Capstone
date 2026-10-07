import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { storageTanks } from '../src/storage-tanks.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const fixtures = [-.72, .72].flatMap(x => [-.57, .57].map(z => ({
  position: [6.7 + x, .125, -5.9 + z - .18], radius: .43, height: x < 0 ? .64 : .79,
})));
const EPSILON = 2e-6;
const triangles = geometry => (geometry.index?.count ?? geometry.attributes.position.count) / 3;
const resourceSet = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const fixtureMatrix = fixture => new THREE.Matrix4().compose(
  new THREE.Vector3(...fixture.position),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), fixture.rotation ?? 0),
  new THREE.Vector3(1, 1, 1),
);
const instanceMatrix = (group, part) => {
  const mesh = group.getObjectByName(part.meshName), matrix = new THREE.Matrix4();
  mesh.getMatrixAt(part.instanceIndex, matrix);
  return matrix;
};
const vertices = geometry => {
  const result = [], positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index++) result.push(new THREE.Vector3().fromBufferAttribute(positions, index));
  return result;
};
function assertValidGeometry(geometry) {
  assert.ok(Object.keys(geometry.parameters).length);
  assert.ok(Object.values(geometry.parameters).every(value => value !== undefined));
  for (const attribute of Object.values(geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
  const points = vertices(geometry), normal = geometry.attributes.normal;
  assert.equal(normal.count, points.length);
  for (let index = 0; index < normal.count; index++)
    assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, index).length() - 1) < 1e-6);
  const indices = geometry.index?.array ?? points.map((_, index) => index);
  assert.equal(indices.length % 3, 0);
  assert.ok([...indices].every(index => index >= 0 && index < points.length));
  for (let offset = 0; offset < indices.length; offset += 3) {
    const [a, b, c] = [points[indices[offset]], points[indices[offset + 1]], points[indices[offset + 2]]];
    assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() > 1e-16, `degenerate triangle ${offset / 3}`);
  }
}
function assertInsideActualSolid(group, part, worldPoint) {
  const geometry = group.getObjectByName(part.meshName).geometry;
  const point = new THREE.Vector3(...worldPoint).applyMatrix4(instanceMatrix(group, part).invert());
  const points = vertices(geometry), indices = geometry.index.array;
  // All three shared primitives are convex; check their actual triangulated planes,
  // not just an analytic circular envelope or the descriptive metadata.
  for (let offset = 0; offset < indices.length; offset += 3) {
    const [a, b, c] = [points[indices[offset]], points[indices[offset + 1]], points[indices[offset + 2]]];
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    assert.ok(normal.dot(point.clone().sub(a)) < .0003, `${part.role} does not contain contact ${worldPoint}`);
  }
}

test('all four coastal tanks have finite, nondegenerate instanced geometry within both LOD budgets', () => {
  for (const detail of [false, true]) {
    const group = storageTanks(THREE, fixtures, { detail });
    assert.equal(group.children.length, 5);
    assert.ok(group.children.length <= 8);
    assert.equal(group.userData.fixtures.length, fixtures.length);
    const totals = fixtures.map(() => 0), checked = new Set();
    for (const mesh of group.children) {
      assert.equal(mesh.isInstancedMesh, true);
      assert.ok(mesh.count > 0);
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      assert.equal(mesh.userData.parts.length, mesh.count);
      if (!checked.has(mesh.geometry)) { assertValidGeometry(mesh.geometry); checked.add(mesh.geometry); }
      for (const part of mesh.userData.parts) {
        totals[part.fixtureIndex] += triangles(mesh.geometry);
        const matrix = instanceMatrix(group, part);
        assert.ok(matrix.determinant() > 0);
        const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
        const transformed = vertices(mesh.geometry).map(point => point.applyMatrix4(matrix));
        const index = mesh.geometry.index.array;
        for (let offset = 0; offset < index.length; offset += 3) {
          const [a, b, c] = [transformed[index[offset]], transformed[index[offset + 1]], transformed[index[offset + 2]]];
          assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() > 1e-24);
        }
        const normal = mesh.geometry.attributes.normal;
        for (let vertex = 0; vertex < normal.count; vertex++) {
          const n = new THREE.Vector3().fromBufferAttribute(normal, vertex).applyNormalMatrix(normalMatrix);
          assert.ok(Math.abs(n.length() - 1) < 1e-6);
        }
      }
    }
    assert.deepEqual(totals, fixtures.map(() => detail ? 1472 : 624));
    assert.ok(totals.every(total => total <= (detail ? 2200 : 700)));
    assert.equal(checked.size, 3);
    group.dispose();
  }
});

test('actual vertices respect bottom-center placement, arbitrary Y rotation and radial footprint', () => {
  const variants = fixtures.map((fixture, index) => ({ ...fixture, rotation: [0, Math.PI / 2, -.73, 2.34][index] }));
  variants.push({ position: [-2, -.3, 4], radius: .21, height: .35, rotation: .48 });
  for (const detail of [false, true]) {
    const group = storageTanks(THREE, variants, { detail });
    const bounds = variants.map(() => new THREE.Box3());
    for (const part of group.userData.parts) {
      const fixture = variants[part.fixtureIndex], inverseRoot = fixtureMatrix(fixture).invert();
      const matrix = instanceMatrix(group, part);
      const geometry = group.getObjectByName(part.meshName).geometry;
      for (const vertex of vertices(geometry)) {
        const local = vertex.applyMatrix4(matrix).applyMatrix4(inverseRoot);
        bounds[part.fixtureIndex].expandByPoint(local);
        assert.ok(Math.hypot(local.x, local.z) <= fixture.radius + .03 + EPSILON, `${part.role}: radial footprint`);
        assert.ok(local.y >= -EPSILON, `${part.role}: ground penetration`);
        assert.ok(local.y <= fixture.height + .23 + EPSILON, `${part.role}: height`);
      }
    }
    variants.forEach((fixture, index) => {
      assert.ok(Math.abs(bounds[index].min.y) < EPSILON);
      assert.ok(bounds[index].max.y > fixture.height);
      assert.deepEqual(group.userData.attachments[index].ground, fixture.position);
      for (const [name, point] of Object.entries(group.userData.attachments[index].local)) {
        const expected = new THREE.Vector3(...point).applyMatrix4(fixtureMatrix(fixture));
        assert.ok(expected.distanceTo(new THREE.Vector3(...group.userData.attachments[index][name])) < 1e-10);
      }
    });
    group.dispose();
  }
});

test('base, cap, ladder, hatch and supported pipe contacts intersect actual solids in both LODs', () => {
  const placements = fixtures.map((fixture, index) => ({ ...fixture, rotation: .37 + index * .9 }));
  for (const detail of [false, true]) {
    const group = storageTanks(THREE, placements, { detail });
    for (let index = 0; index < placements.length; index++) {
      const parts = group.userData.parts.filter(part => part.fixtureIndex === index);
      const roles = new Map(parts.map(part => [part.role, part]));
      for (const role of ['footing', 'shell', 'base-chime', 'roof-rim', 'roof-cap', 'hatch-neck', 'hatch-lid',
        'ladder-rail-left', 'ladder-rail-right', 'pipe-spigot', 'pipe-flange', 'pipe-support', 'pipe-drop'])
        assert.ok(roles.has(role), role);
      const grounded = new Set(['ground']);
      for (const part of parts) {
        assert.ok(part.contacts.length);
        for (const contact of part.contacts) {
          assertInsideActualSolid(group, part, contact.worldPoint);
          if (contact.supportRole === 'ground') {
            assert.equal(part.role, 'footing');
            assert.equal(contact.point[1], 0);
          } else {
            assert.ok(roles.has(contact.supportRole));
            assertInsideActualSolid(group, roles.get(contact.supportRole), contact.worldPoint);
          }
        }
      }
      for (let pass = 0; pass < parts.length; pass++)
        for (const part of parts)
          if (part.contacts.some(contact => grounded.has(contact.supportRole))) grounded.add(part.role);
      assert.equal(grounded.size, roles.size + 1, 'every part has a supported path to the ground');
      assert.equal(roles.get('roof-rim').contacts[0].supportRole, 'shell');
      assert.equal(roles.get('roof-cap').contacts[0].supportRole, 'roof-rim');
    }
    group.dispose();
  }
});

test('LOD changes tessellation and rung density, not tank massing, service placement or anchors', () => {
  const coarse = storageTanks(THREE, fixtures, { detail: false }), detailed = storageTanks(THREE, fixtures);
  assert.deepEqual(coarse.userData.attachments, detailed.userData.attachments);
  const dimensions = group => group.userData.parts.filter(part => !part.role.startsWith('ladder-rung-'))
    .map(({ role, fixtureIndex, position, scale, rotation }) => ({ role, fixtureIndex, position, scale, rotation }));
  assert.deepEqual(dimensions(coarse), dimensions(detailed));
  coarse.dispose(); detailed.dispose();
});

test('whole support interfaces seat on real geometry, including coarse ladder feet and roof perimeter', () => {
  for (const detail of [false, true]) {
    const group = storageTanks(THREE, fixtures.map((fixture, index) => ({ ...fixture, rotation: index * .73 })), { detail });
    for (let fixtureIndex = 0; fixtureIndex < fixtures.length; fixtureIndex++) {
      const roles = new Map(group.userData.parts.filter(part => part.fixtureIndex === fixtureIndex).map(part => [part.role, part]));
      for (const [role, face, supportRole] of [
        ['shell', -.5, 'footing'], ['shell', .5, 'roof-rim'], ['base-chime', -.5, 'footing'],
        ['roof-cap', -.5, 'roof-rim'], ['hatch-neck', -.5, 'roof-cap'], ['hatch-neck', .5, 'hatch-lid'],
        ['ladder-rail-left', -.5, 'footing'], ['ladder-rail-right', -.5, 'footing'],
        ['pipe-support', -.5, 'footing'], ['pipe-drop', -.5, 'pipe-support'],
      ]) {
        const part = roles.get(role), mesh = group.getObjectByName(part.meshName), matrix = instanceMatrix(group, part);
        const faceVertices = vertices(mesh.geometry).filter(vertex => Math.abs(vertex.y - face) < 1e-7);
        assert.ok(faceVertices.length >= 4);
        for (const vertex of faceVertices)
          assertInsideActualSolid(group, roles.get(supportRole), vertex.applyMatrix4(matrix).toArray());
      }
    }
    group.dispose();
  }
});

test('every allocated resource is used, factory-local and disposed once across repeated lifecycles', () => {
  for (const detail of [false, true]) for (let cycle = 0; cycle < 3; cycle++) {
    const allocated = new Set(), instrumented = { ...THREE };
    for (const name of ['CylinderGeometry', 'BoxGeometry', 'MeshStandardMaterial'])
      instrumented[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const first = storageTanks(instrumented, fixtures, { detail });
    assert.deepEqual(resourceSet(first), allocated);
    assert.equal(allocated.size, 6);
    const second = storageTanks(THREE, fixtures, { detail });
    const secondResources = resourceSet(second);
    assert.ok([...allocated].every(resource => !secondResources.has(resource)));
    assert.ok(first.children.filter(mesh => mesh.geometry === first.children[0].geometry).length >= 3);
    const events = new Map([...allocated, ...first.children, ...secondResources, ...second.children].map(resource => [resource, 0]));
    events.forEach((_, resource) => resource.addEventListener('dispose', () => events.set(resource, events.get(resource) + 1)));
    first.dispose(); first.dispose();
    for (const resource of [...allocated, ...first.children]) assert.equal(events.get(resource), 1);
    for (const resource of [...secondResources, ...second.children]) assert.equal(events.get(resource), 0);
    second.dispose(); second.dispose();
    assert.ok([...events.values()].every(count => count === 1));
  }
});

test('invalid inputs, including a late invalid fixture, fail before accessing Three or allocating', () => {
  const invalid = [
    undefined, null, [], {}, [null], [{}], new Array(1),
    ...[0, -1, NaN, Infinity, '1', Number.MIN_VALUE, Number.MAX_VALUE].flatMap(value => [
      [{ ...fixtures[0], radius: value }], [{ ...fixtures[0], height: value }],
    ]),
    ...[undefined, null, [], [0, 0], [0, 0, 0, 0], new Array(3), [0, NaN, 0], [Infinity, 0, 0], ['0', 0, 0]]
      .map(position => [{ ...fixtures[0], position }]),
    ...[null, NaN, Infinity, '0'].map(rotation => [{ ...fixtures[0], rotation }]),
    [fixtures[0], { ...fixtures[1], height: 0 }],
  ];
  let reads = 0;
  const noAllocations = new Proxy({}, { get() { reads++; throw new Error('Three accessed before validation'); } });
  for (const input of invalid) assert.throws(() => storageTanks(noAllocations, input), /[Ss]torage tank/);
  assert.throws(() => storageTanks(noAllocations, fixtures, { detail: 'false' }), /boolean/);
  assert.equal(reads, 0);
});

test('returned placement metadata does not retain mutable caller arrays', () => {
  const input = structuredClone(fixtures), group = storageTanks(THREE, input);
  const matrices = group.children.map(mesh => [...mesh.instanceMatrix.array]);
  input[0].position[0] = 500; input[0].radius = 10;
  assert.deepEqual(group.userData.fixtures[0].position, fixtures[0].position);
  assert.equal(group.userData.fixtures[0].radius, fixtures[0].radius);
  assert.deepEqual(group.children.map(mesh => [...mesh.instanceMatrix.array]), matrices);
  group.dispose();
});
