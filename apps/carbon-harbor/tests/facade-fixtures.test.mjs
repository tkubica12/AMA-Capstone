import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { facadeFixtures } from '../src/facade-fixtures.mjs';
const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const kinds = ['window', 'personnel-door', 'loading-door'];
const sizes = [[.07, .065], [.14, .23], [.39, .28]];
const placements = kinds.map((kind, index) => ({ kind, width: sizes[index][0], height: sizes[index][1], position: [index, .125, -2] }));
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const dispose = group => { group.children.forEach(mesh => mesh.dispose()); resources(group).forEach(resource => resource.dispose()); };
const triangles = group => group.children.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3 * mesh.count, 0);
function inspect(group, fixtures, detail) {
  assert.equal(group.name, 'facade-fixtures'); assert.equal(group.userData.assetFamily, 'facade-fixtures-v1');
  assert.ok(group.children.length <= 8); group.updateMatrixWorld(true);
  const bounds = fixtures.map(() => new THREE.Box3()), localBounds = fixtures.map(() => new THREE.Box3());
  const roots = fixtures.map(fixture => new THREE.Matrix4().makeRotationY(fixture.rotation ?? 0).setPosition(...fixture.position));
  const counts = fixtures.map(() => 0), actualWorld = new THREE.Box3();
  for (const mesh of group.children) {
    assert.ok(mesh.isInstancedMesh); assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    const position = mesh.geometry.attributes.position, normal = mesh.geometry.attributes.normal, index = mesh.geometry.index.array;
    assert.ok(position.array.every(Number.isFinite)); assert.ok(normal.array.every(Number.isFinite));
    assert.ok(index.every(value => Number.isInteger(value) && value >= 0 && value < position.count));
    for (let vertex = 0; vertex < normal.count; vertex++)
      assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, vertex).length() - 1) < 1e-6);
    for (let triangle = 0; triangle < index.length; triangle += 3) {
      const [a, b, c] = [...index.slice(triangle, triangle + 3)].map(vertex => new THREE.Vector3().fromBufferAttribute(position, vertex));
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 0);
    }
    for (let instance = 0; instance < mesh.count; instance++) {
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(instance, matrix);
      assert.ok(matrix.determinant() > 0);
      const { fixtureIndex } = mesh.userData.parts[instance], inverse = roots[fixtureIndex].clone().invert();
      counts[fixtureIndex] += index.length / 3;
      for (let vertex = 0; vertex < position.count; vertex++) {
        const world = new THREE.Vector3().fromBufferAttribute(position, vertex).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld);
        bounds[fixtureIndex].expandByPoint(world); actualWorld.expandByPoint(world);
        localBounds[fixtureIndex].expandByPoint(world.clone().applyMatrix4(inverse));
      }
    }
  }
  fixtures.forEach((fixture, index) => {
    const { width: w, height: h, position, rotation = 0 } = fixture, d = Math.min(Math.min(w, h) * .1, .035);
    const expected = new THREE.Box3(new THREE.Vector3(-w / 2, 0, 0), new THREE.Vector3(w / 2, h, d));
    const declared = group.userData.attachments[index];
    assert.deepEqual(declared.wall, position); assert.deepEqual(declared.outward, [Math.sin(rotation), 0, Math.cos(rotation)]);
    assert.deepEqual(declared.localBounds, { min: expected.min.toArray(), max: expected.max.toArray() });
    assert.ok(d <= Math.min(w, h) * .12 && d <= .035);
    for (const end of ['min', 'max']) for (let axis = 0; axis < 3; axis++)
      assert.ok(Math.abs(localBounds[index][end].getComponent(axis) - expected[end].getComponent(axis)) < 1e-6);
    const envelope = expected.clone().applyMatrix4(roots[index]).expandByScalar(1e-6);
    assert.ok(envelope.containsBox(bounds[index])); assert.ok(counts[index] <= (detail ? 900 : 400));
  });
  const computed = new THREE.Box3().setFromObject(group);
  assert.ok(computed.min.distanceTo(actualWorld.min) < 1e-6); assert.ok(computed.max.distanceTo(actualWorld.max) < 1e-6);
}
test('all facade kinds retain bounded positive 3D geometry in both tiers, including rotated and capped-depth placements', () => {
  for (const detail of [false, true]) for (const rotation of [0, Math.PI / 2, Math.PI, -.67]) {
    const fixtures = placements.flatMap(fixture => [fixture, { ...fixture, width: 1.4, height: 2.2, position: [3, .2, 1] }])
      .map(fixture => ({ ...fixture, rotation }));
    const group = facadeFixtures(THREE, fixtures, { detail }); inspect(group, fixtures, detail); dispose(group);
  }
});
test('silhouettes keep supported frames, recessed glazing/leaves and restrained transparent glass', () => {
  for (const [index, fixture] of placements.entries()) for (const detail of [false, true]) {
    const group = facadeFixtures(THREE, [fixture], { detail }), roles = group.children.flatMap(mesh => mesh.userData.parts.map(part => part.role));
    const parts = new Map();
    for (const mesh of group.children) mesh.userData.parts.forEach(({ role }, instance) => {
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(instance, matrix);
      const bounds = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position).applyMatrix4(matrix);
      if (!parts.has(role)) parts.set(role, []);
      parts.get(role).push(bounds);
    });
    const touches = (a, b) => a.clone().expandByScalar(1e-8).intersectsBox(b);
    for (const role of ['jamb', 'head', index === 0 ? 'sill' : 'threshold', ['mullion', 'handle-lever', 'sectional-panel'][index]])
      assert.ok(roles.includes(role));
    assert.equal(roles.filter(role => role === 'sectional-panel').length, index === 2 ? (detail ? 6 : 4) : 0);
    assert.equal(roles.filter(role => role === 'pane').length, index === 0 ? (detail ? 4 : 2) : 0);
    for (const inset of parts.get(['pane', 'door-leaf', 'sectional-panel'][index]))
      assert.ok(inset.max.z < parts.get('head')[0].max.z);
    if (index === 0) {
      assert.ok(touches(parts.get('mullion')[0], parts.get('head')[0]));
      assert.ok(touches(parts.get('mullion')[0], parts.get('sill')[0]));
      assert.ok(parts.get('pane').every(pane => touches(pane, parts.get('mullion')[0])));
      const { material } = group.children.find(mesh => mesh.name === 'facade-glass');
      assert.ok(material.transparent && material.opacity < 1 && material.roughness >= .4);
      assert.equal(material.emissive.getHex(), 0);
    } else if (index === 1) {
      for (const [a, b] of [['door-leaf', 'handle-plate'], ['handle-plate', 'handle-spindle'], ['handle-spindle', 'handle-lever']])
        assert.ok(touches(parts.get(a)[0], parts.get(b)[0]));
    } else {
      assert.ok(parts.get('pull-bracket').every(bracket => touches(bracket, parts.get('pull')[0])));
    }
    assert.ok(triangles(group) <= (detail ? 900 : 400)); dispose(group);
  }
});
test('mixed assemblies batch globally, clone descriptors and own exactly their used resources across repeated disposal', () => {
  for (let iteration = 0; iteration < 8; iteration++) {
    const input = structuredClone(placements), first = facadeFixtures(THREE, input), second = facadeFixtures(THREE, input);
    assert.equal(first.children.length, 5); assert.equal(new Set(first.children.map(mesh => mesh.geometry)).size, 1);
    input[0].position[0] = 99; assert.deepEqual(first.userData.fixtures, placements);
    assert.ok([...resources(first)].every(resource => !resources(second).has(resource)));
    const a = new Map(), b = new Map();
    for (const [group, events] of [[first, a], [second, b]])
      for (const resource of [...resources(group), ...group.children]) resource.addEventListener('dispose', () => events.set(resource, (events.get(resource) ?? 0) + 1));
    dispose(first); assert.equal(b.size, 0); assert.equal(a.size, resources(first).size + first.children.length);
    inspect(second, placements, true); dispose(second); assert.ok([...a.values(), ...b.values()].every(count => count === 1));
    assert.equal(b.size, resources(second).size + second.children.length);
  }
});
test('invalid fixtures fail explicitly before allocating geometry or material resources', () => {
  const fixture = placements[0], missingCoordinate = [0, , 0];
  const invalid = [null, [], [null], Array(1), [{}], [{ ...fixture, kind: 'other' }], [{ ...fixture, rotation: Infinity }],
    ...[0, -1, NaN, Infinity, '1', null].flatMap(value => ['width', 'height'].map(key => [{ ...fixture, [key]: value }])),
    ...[null, [0, 0], [0, NaN, 0], missingCoordinate].map(position => [{ ...fixture, position }]),
    [{ ...fixture, width: Number.MIN_VALUE }], [{ ...fixture, position: [1e100, 0, 0] }]];
  const guard = { ...THREE, BoxGeometry: class { constructor() { assert.fail('allocated before validation'); } } };
  for (const fixtures of invalid) assert.throws(() => facadeFixtures(guard, fixtures), /[Ff]acade/);
  assert.throws(() => facadeFixtures(null, placements), /THREE/);
  assert.throws(() => facadeFixtures(THREE, placements, { detail: 'yes' }), /detail/);
});
