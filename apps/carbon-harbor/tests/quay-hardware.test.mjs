import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { quayHardware } from '../src/quay-hardware.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const epsilon = 2e-7;
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const dispose = group => {
  group.children.forEach(mesh => mesh.dispose());
  resources(group).forEach(resource => resource.dispose());
};
const close = (actual, expected, message = '') => assert.ok(Math.abs(actual - expected) < epsilon, `${message}: ${actual} != ${expected}`);
const vectorClose = (actual, expected) => expected.forEach((value, axis) => close(actual[axis], value, `axis ${axis}`));

function geometryParts(group) {
  const parts = new Map(); group.updateMatrixWorld(true);
  for (const mesh of group.children) for (let index = 0; index < mesh.count; index++) {
    const matrix = new THREE.Matrix4(); mesh.getMatrixAt(index, matrix); matrix.premultiply(mesh.matrixWorld);
    const position = mesh.geometry.attributes.position, vertices = Array.from({ length: position.count },
      (_, index) => new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(matrix));
    const triangles = [], indices = mesh.geometry.index.array;
    for (let index = 0; index < indices.length; index += 3)
      triangles.push(new THREE.Triangle(...[indices[index], indices[index + 1], indices[index + 2]].map(index => vertices[index])));
    const bounds = new THREE.Box3().setFromPoints(vertices);
    const part = mesh.userData.parts[index];
    assert.ok(!parts.has(part.id)); parts.set(part.id, { ...part, vertices, triangles, bounds, mesh, matrix });
  }
  return parts;
}

// AABB overlap alone cannot prove a cylinder, cast head or spring touches.
// Boundary distance plus solid angle tests the actual transformed triangles.
function contains(part, point) {
  const p = new THREE.Vector3(...point), closest = new THREE.Vector3();
  if (!part.bounds.clone().expandByScalar(epsilon).containsPoint(p)) return false;
  if (part.triangles.some(triangle => triangle.closestPointToPoint(p, closest).distanceTo(p) < epsilon)) return true;
  let angle = 0;
  for (const triangle of part.triangles) {
    const a = triangle.a.clone().sub(p), b = triangle.b.clone().sub(p), c = triangle.c.clone().sub(p);
    angle += 2 * Math.atan2(a.dot(b.clone().cross(c)),
      a.length() * b.length() * c.length() + a.dot(b) * c.length() + b.dot(c) * a.length() + c.dot(a) * b.length());
  }
  return Math.abs(Math.abs(angle) - 4 * Math.PI) < 1e-5;
}

function inspect(group) {
  assert.equal(group.name, 'quay-hardware'); assert.equal(group.userData.assetFamily, 'quay-hardware-v1');
  const parts = geometryParts(group), bounds = new THREE.Box3(), fixtureBounds = Array.from({ length: 10 }, () => new THREE.Box3());
  let triangles = 0, instances = 0;
  for (const mesh of group.children) {
    assert.ok(mesh.isInstancedMesh && mesh.count > 0);
    assert.equal(mesh.material.transparent, false); assert.equal(mesh.material.emissive.getHex(), 0);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    const { geometry } = mesh, position = geometry.attributes.position, normal = geometry.attributes.normal;
    for (const attribute of Object.values(geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
    assert.ok(geometry.index.array.every(index => Number.isInteger(index) && index >= 0 && index < position.count));
    for (let index = 0; index < normal.count; index++)
      assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, index).length() - 1) < 1e-6);
    triangles += geometry.index.count / 3 * mesh.count; instances += mesh.count;
  }
  for (const part of parts.values()) {
    assert.ok(part.matrix.determinant() > 0);
    let volume = 0;
    for (const triangle of part.triangles) {
      assert.ok(triangle.getArea() > 1e-12, `${part.id} collapsed face`);
      volume += triangle.a.dot(triangle.b.clone().cross(triangle.c)) / 6;
    }
    assert.ok(volume > 1e-10, `${part.id} inward or open surface: ${volume}`);
    bounds.union(part.bounds); fixtureBounds[part.fixtureIndex].union(part.bounds);
  }
  vectorClose(bounds.min.toArray(), [-1.3625, -.21, 1.29]);
  vectorClose(bounds.max.toArray(), [1.3625, .228, 1.729]);
  for (const end of ['min', 'max']) {
    vectorClose(group.userData.bounds[end], bounds[end].toArray());
    fixtureBounds.forEach((bound, index) => vectorClose(group.userData.fixtureBounds[index][end], bound[end].toArray()));
  }
  group.userData.fixtures.forEach((fixture, index) => {
    const bounds = fixtureBounds[index], center = bounds.getCenter(new THREE.Vector3());
    vectorClose(fixture.position, [center.x, bounds.min.y, center.z]);
    assert.equal(fixture.rotation, 0);
  });
  assert.ok(group.children.length <= 12); assert.ok(triangles <= 9000, `${triangles} triangles`);
  assert.deepEqual(group.userData.budgets, {
    drawObjects: group.children.length, triangles, instances,
    geometries: new Set(group.children.map(mesh => mesh.geometry)).size,
    materials: new Set(group.children.map(mesh => mesh.material)).size,
  });
  return parts;
}

for (const detail of [false, true]) {
  test(`${detail ? 'detail' : 'coarse'}: closed, outward, finite geometry retains the exact legacy envelope and budget`, () => {
    const group = quayHardware(THREE, { detail }); inspect(group); dispose(group);
  });
  test(`${detail ? 'detail' : 'coarse'}: every primitive has real connected contacts and a path to the quay substrate`, () => {
    const group = quayHardware(THREE, { detail }), parts = geometryParts(group), edges = new Map([...parts.keys()].map(id => [id, new Set()]));
    for (const { a, b, position } of group.userData.contacts) {
      assert.ok(parts.has(a) && parts.has(b)); assert.equal(parts.get(a).fixtureIndex, parts.get(b).fixtureIndex);
      assert.ok(contains(parts.get(a), position), `${a} misses ${position}`);
      assert.ok(contains(parts.get(b), position), `${b} misses ${position}`);
      edges.get(a).add(b); edges.get(b).add(a);
    }
    const names = new Set();
    for (const socket of group.userData.attachments) {
      assert.ok(!names.has(socket.name)); names.add(socket.name);
      assert.ok(contains(parts.get(socket.partId), socket.position), `${socket.name} misses actual triangles`);
      assert.equal(parts.get(socket.partId).fixtureIndex, socket.fixtureIndex);
    }
    for (let index = 0; index < 10; index++) {
      const reached = new Set(group.userData.attachments.filter(socket => socket.fixtureIndex === index && socket.kind === 'substrate').map(socket => socket.partId));
      const pending = [...reached]; assert.ok(pending.length > 0);
      while (pending.length) for (const next of edges.get(pending.pop()))
        if (!reached.has(next)) { reached.add(next); pending.push(next); }
      assert.deepEqual([...reached].sort(), [...parts.values()].filter(part => part.fixtureIndex === index).map(part => part.id).sort());
    }
    dispose(group);
  });
}

test('stable sockets and silhouettes preserve five exact shore anchors, fender planes and attached ladder in both tiers', () => {
  const coarse = quayHardware(THREE, { detail: false }), detailed = quayHardware(THREE);
  assert.deepEqual(coarse.userData.attachments, detailed.userData.attachments);
  assert.deepEqual(coarse.userData.fixtures, detailed.userData.fixtures);
  for (const end of ['min', 'max']) {
    vectorClose(coarse.userData.bounds[end], detailed.userData.bounds[end]);
    coarse.userData.fixtureBounds.forEach((bounds, index) => vectorClose(bounds[end], detailed.userData.fixtureBounds[index][end]));
  }
  for (const group of [coarse, detailed]) {
    const parts = geometryParts(group);
    assert.deepEqual(group.userData.attachments.filter(socket => socket.kind === 'mooring').map(socket => socket.position),
      [-1.31, -.66, 0, .66, 1.31].map(x => [x, .207, 1.34]));
    [-1.31, -.66, 0, .66, 1.31].forEach((x, index) => {
      const base = parts.get(`bollard-${index}-base`);
      vectorClose(base.bounds.min.toArray(), [x - .0525, .14, 1.29]);
      vectorClose(base.bounds.max.toArray(), [x + .0525, .156, 1.39]);
    });
    [-.64, -.2, .26, .7].forEach((x, index) => {
      const face = parts.get(`fender-${index + 5}-rubber-face`);
      vectorClose(face.bounds.min.toArray(), [x - .075, -.083, 1.6925]);
      vectorClose(face.bounds.max.toArray(), [x + .075, .107, 1.7205]);
      assert.ok(contains(parts.get(`fender-${index + 5}-wall-mount`), [x, .014, 1.5]));
    });
    assert.equal([...parts.values()].filter(part => part.role.startsWith('rung-')).length, 9);
    for (const [side, x] of [-1.2, -1.11].entries()) {
      const rail = parts.get(`ladder-9-rail-${side}`);
      vectorClose(rail.bounds.min.toArray(), [x - .006, -.21, 1.51]);
      vectorClose(rail.bounds.max.toArray(), [x + .006, .18, 1.522]);
    }
    assert.ok(![...parts.keys()].some(name => /rope|mooring-line|vessel/.test(name)));
    dispose(group);
  }
});

test('construction is deterministic, metadata is independent and every allocated resource is used', () => {
  for (const detail of [false, true]) {
    const allocated = new Set(), instrumented = { ...THREE };
    for (const name of ['BufferGeometry', 'BoxGeometry', 'CylinderGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
      instrumented[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const first = quayHardware(instrumented, { detail }), second = quayHardware(THREE, { detail });
    assert.deepEqual(allocated, new Set([...resources(first), ...first.children]));
    assert.deepEqual(first.userData, second.userData);
    first.children.forEach((mesh, index) => {
      assert.deepEqual(mesh.instanceMatrix.array, second.children[index].instanceMatrix.array);
      assert.deepEqual(mesh.geometry.attributes.position.array, second.children[index].geometry.attributes.position.array);
      assert.deepEqual(mesh.geometry.index.array, second.children[index].geometry.index.array);
      assert.deepEqual(mesh.userData, second.children[index].userData);
    });
    first.userData.fixtures[0].position[0] = 200;
    first.userData.attachments[0].position[0] = 300;
    assert.equal(second.userData.fixtures[0].position[0], -1.31);
    assert.equal(second.userData.attachments[0].position[0], -1.31);
    assert.ok([...resources(first)].every(resource => !resources(second).has(resource)));
    dispose(first); dispose(second);
  }
});

test('repeated independent disposal releases each used resource and instance once without affecting a survivor', () => {
  for (let iteration = 0; iteration < 5; iteration++) {
    const first = quayHardware(THREE, { detail: iteration % 2 === 0 }), second = quayHardware(THREE);
    const events = new Map(), survivors = new Map();
    for (const [group, counts] of [[first, events], [second, survivors]])
      for (const resource of [...resources(group), ...group.children])
        resource.addEventListener('dispose', () => counts.set(resource, (counts.get(resource) ?? 0) + 1));
    dispose(first); assert.equal(survivors.size, 0);
    assert.equal(events.size, resources(first).size + first.children.length);
    assert.ok([...events.values()].every(count => count === 1)); inspect(second);
    dispose(second); assert.equal(survivors.size, resources(second).size + second.children.length);
    assert.ok([...survivors.values()].every(count => count === 1));
  }
});

test('invalid THREE/options fail before allocating resources', () => {
  const guard = { ...THREE, Group: class { constructor() { assert.fail('allocated before validation'); } } };
  for (const detail of [null, 0, 1, '', 'true', [], {}, NaN])
    assert.throws(() => quayHardware(guard, { detail }), /detail/);
  for (const input of [null, undefined, {}, { Group: THREE.Group }])
    assert.throws(() => quayHardware(input), /THREE/);
  for (const options of [null, true, false, 0, '', 'true', [], () => {}])
    assert.throws(() => quayHardware(guard, options), /options/);
});
