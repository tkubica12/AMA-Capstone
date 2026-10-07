import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { harborSilos } from '../src/harbor-silos.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const EPSILON = 2e-6;
const placements = Array.from({ length: 3 }, (_, i) => ({ position: [-.75 + i * .54, .14, -.93], radius: .205, height: 1.085 }));
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const dispose = group => { group.children.forEach(mesh => mesh.dispose()); resources(group).forEach(resource => resource.dispose()); };
const budgets = group => ({
  draws: group.children.length,
  triangles: group.children.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count / 3 * mesh.count, 0),
});
const assertBounds = (actual, expected) => {
  for (const end of ['min', 'max']) for (let axis = 0; axis < 3; axis++)
    assert.ok(Math.abs(actual[end].getComponent(axis) - expected[end][axis]) < EPSILON,
      `${end}[${axis}]: ${actual[end].getComponent(axis)} vs ${expected[end][axis]}`);
};

function inspect(group) {
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3(), fixtures = group.userData.fixtures.map(() => ({ bounds: new THREE.Box3(), parts: new Map() }));
  for (const mesh of group.children) {
    assert.ok(mesh.isInstancedMesh); assert.equal(mesh.count, fixtures.length);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    assert.equal(mesh.geometry.groups.length, 0, 'one material draw per batch');
    const { position, normal } = mesh.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite)); assert.ok(normal.array.every(Number.isFinite));
    assert.equal(position.count, normal.count); assert.equal(position.count % 3, 0);
    for (let vertex = 0; vertex < normal.count; vertex++)
      assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, vertex).length() - 1) < 1e-6);
    assert.equal(mesh.userData.parts.reduce((sum, part) => sum + part.count, 0), position.count);
    let expectedStart = 0;
    for (const part of mesh.userData.parts) {
      assert.equal(part.start, expectedStart); expectedStart += part.count;
      assert.ok(part.count > 0 && part.count % 3 === 0);
    }
    for (let instance = 0; instance < mesh.count; instance++) {
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(instance, matrix); matrix.premultiply(mesh.matrixWorld);
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix), record = fixtures[instance];
      assert.ok(matrix.determinant() > 0);
      for (const part of mesh.userData.parts) {
        const triangles = [], partBounds = new THREE.Box3();
        for (let i = part.start; i < part.start + part.count; i += 3) {
          const points = [i, i + 1, i + 2].map(vertex => new THREE.Vector3().fromBufferAttribute(position, vertex).applyMatrix4(matrix));
          const triangle = new THREE.Triangle(...points);
          assert.ok(triangle.getArea() > 1e-20, `${part.id}: degenerate actual triangle`);
          const faceNormal = triangle.getNormal(new THREE.Vector3()), expectedNormal = new THREE.Vector3();
          for (const vertex of [i, i + 1, i + 2]) {
            const n = new THREE.Vector3().fromBufferAttribute(normal, vertex);
            expectedNormal.add(n);
            assert.ok(faceNormal.dot(n.applyMatrix3(normalMatrix).normalize()) > 0,
              `${part.id}: transformed normal points inside the surface`);
          }
          const localTriangle = new THREE.Triangle(...[i, i + 1, i + 2].map(vertex =>
            new THREE.Vector3().fromBufferAttribute(position, vertex)));
          assert.ok(localTriangle.getNormal(new THREE.Vector3()).dot(expectedNormal.normalize()) > .96,
            `${part.id}: reversed winding or inconsistent unscaled normals`);
          triangles.push(triangle);
          for (const point of points) { bounds.expandByPoint(point); record.bounds.expandByPoint(point); partBounds.expandByPoint(point); }
        }
        assert.ok(!record.parts.has(part.id));
        record.parts.set(part.id, { ...part, triangles, bounds: partBounds });
      }
    }
  }
  assertBounds(bounds, group.userData.bounds);
  const computed = new THREE.Box3().setFromObject(group);
  assert.ok(computed.min.distanceTo(bounds.min) < EPSILON);
  assert.ok(computed.max.distanceTo(bounds.max) < EPSILON);
  fixtures.forEach((record, index) => assertBounds(record.bounds, group.userData.attachments[index].bounds));
  return { bounds, fixtures };
}

function onSurface(part, point) {
  const target = new THREE.Vector3(...point), closest = new THREE.Vector3();
  return part.triangles.some(triangle => triangle.closestPointToPoint(target, closest).distanceTo(target) < EPSILON);
}

test('actual finite geometry preserves default envelope, cap height and nondegenerate apex in both tiers', () => {
  for (const detail of [false, true]) {
    const group = harborSilos(THREE, placements, { detail }), { fixtures } = inspect(group);
    assert.equal(group.name, 'harbor-silos'); assert.equal(group.userData.assetFamily, 'harbor-silos-v1');
    assert.equal(group.userData.illustrative, true);
    for (const [i, record] of fixtures.entries()) {
      const [x, y, z] = placements[i].position;
      assertBounds(record.bounds, { min: [x - .205, y, z - .205], max: [x + .205, y + 1.085, z + .205] });
      assert.ok(Math.abs(record.parts.get('cap').bounds.min.y - 1.105) < EPSILON);
      assert.ok(Math.abs(record.parts.get('hatch').bounds.max.y - 1.225) < EPSILON);
      assert.ok(Math.abs(record.parts.get('hatch').bounds.max.y - record.parts.get('cap').bounds.min.y - .12) < EPSILON);
      const apex = record.parts.get('hatch');
      assert.ok(apex.bounds.getSize(new THREE.Vector3()).x > .059);
      assert.ok(apex.triangles.some(triangle => triangle.getNormal(new THREE.Vector3()).y > .9999));
      for (const part of record.parts.values()) for (const triangle of part.triangles) for (const vertex of [triangle.a, triangle.b, triangle.c])
        assert.ok(Math.hypot(vertex.x - x, vertex.z - z) <= .205 + EPSILON, `${part.id}: radial envelope expansion`);
      assert.equal([...record.parts.values()].filter(part => part.role === 'circumferential-seam').length, 3);
    }
    assert.deepEqual(budgets(group), { draws: 3, triangles: (detail ? 2004 : 1876) * placements.length });
    assert.equal(group.userData.budget.triangles, budgets(group).triangles);
    assert.ok(budgets(group).draws <= 8 * placements.length);
    assert.ok(budgets(group).triangles <= 2200 * placements.length);
    dispose(group);
  }
});

test('all contacts lie on actual surfaces and every part joins the grounded base', () => {
  for (const detail of [false, true]) for (const rotation of [0, .63, Math.PI / 2, -1.43]) {
    const input = placements.map((fixture, index) => ({
      ...fixture, rotation, radius: fixture.radius * (1 + index * .35), height: fixture.height * (1 + index * .2),
    }));
    const group = harborSilos(THREE, input, { detail }), { fixtures } = inspect(group);
    for (const [fixtureIndex, { parts }] of fixtures.entries()) {
      const graph = new Map([...parts.keys()].map(id => [id, new Set()]));
      const ground = group.userData.attachments[fixtureIndex].ground;
      assert.ok(onSurface(parts.get('base'), ground));
      assert.ok(Math.abs(parts.get('base').bounds.min.y - input[fixtureIndex].position[1]) < EPSILON);
      for (const { a, b, point } of group.userData.contacts.filter(contact => contact.fixtureIndex === fixtureIndex)) {
        assert.ok(parts.has(a) && parts.has(b));
        assert.ok(onSurface(parts.get(a), point), `${a}: actual contact absent at ${point}`);
        assert.ok(onSurface(parts.get(b), point), `${b}: actual contact absent at ${point}`);
        graph.get(a).add(b); graph.get(b).add(a);
      }
      const reached = new Set(['base']), queue = ['base'];
      while (queue.length) for (const id of graph.get(queue.shift())) if (!reached.has(id)) { reached.add(id); queue.push(id); }
      assert.equal(reached.size, parts.size, 'every real part must be in one grounded assembly');
    }
    dispose(group);
  }
});

test('closed bodies, bands, cap, hatch and service fittings have outward winding and watertight nonzero solids', () => {
  for (const detail of [false, true]) {
    const group = harborSilos(THREE, [{ position: [0, 0, 0], radius: .205, height: 1.085 }], { detail });
    const { parts } = inspect(group).fixtures[0];
    const key = point => point.toArray().map(value => Math.round(value * 1e7)).join(',');
    for (const part of parts.values()) {
      const edges = new Map(); let volume = 0;
      for (const triangle of part.triangles) {
        const points = [triangle.a, triangle.b, triangle.c];
        volume += triangle.a.dot(triangle.b.clone().cross(triangle.c)) / 6;
        for (let i = 0; i < 3; i++) {
          const a = key(points[i]), b = key(points[(i + 1) % 3]), edge = [a, b].sort().join('|');
          assert.notEqual(a, b);
          const entry = edges.get(edge) ?? { count: 0, orientation: 0 };
          entry.count++; entry.orientation += a < b ? 1 : -1; edges.set(edge, entry);
        }
      }
      assert.ok(volume > 1e-10, `${part.id}: inward or zero-volume shell`);
      for (const edge of edges.values()) {
        assert.equal(edge.count, 2, `${part.id}: open or duplicate triangle edge`);
        assert.equal(edge.orientation, 0, `${part.id}: inconsistent edge direction`);
      }
    }
    dispose(group);
  }
});

test('coarse keeps exact structural silhouette, service mount, hatch and attachment contacts', () => {
  const coarse = harborSilos(THREE, placements, { detail: false }), detailed = harborSilos(THREE, placements);
  assert.deepEqual(coarse.userData.bounds, detailed.userData.bounds);
  assert.deepEqual(coarse.userData.attachments, detailed.userData.attachments);
  assert.deepEqual(coarse.userData.contacts, detailed.userData.contacts.filter(contact => !contact.detailOnly));
  for (const mesh of coarse.children) {
    const other = detailed.children.find(child => child.name === mesh.name);
    assert.deepEqual(mesh.instanceMatrix.array, other.instanceMatrix.array);
    for (const part of mesh.userData.parts) {
      const counterpart = other.userData.parts.find(candidate => candidate.id === part.id);
      assert.equal(part.count, counterpart.count); assert.equal(counterpart.detailOnly, false);
      for (const key of ['position', 'normal'])
        assert.deepEqual(mesh.geometry.attributes[key].array.slice(part.start * 3, (part.start + part.count) * 3),
          other.geometry.attributes[key].array.slice(counterpart.start * 3, (counterpart.start + counterpart.count) * 3));
    }
  }
  assert.ok(budgets(coarse).triangles < budgets(detailed).triangles);
  dispose(coarse); dispose(detailed);
});

test('heterogeneous transformed fixtures retain measured bounds and batch cost independent of fixture count', () => {
  const inputs = [
    { position: [5, .2, -3], radius: .02, height: .08, rotation: .37 },
    { position: [-7, 2, 4], radius: 1.2, height: 4.8, rotation: -.94 },
    { position: [0, 0, 0], radius: .001, height: .001, rotation: 1.7 },
  ];
  for (const detail of [false, true]) {
    const group = harborSilos(THREE, inputs, { detail }), { fixtures } = inspect(group);
    assert.equal(budgets(group).draws, 3);
    for (const [i, record] of fixtures.entries()) {
      const fixture = inputs[i], root = new THREE.Matrix4().makeRotationY(fixture.rotation).setPosition(...fixture.position).invert();
      const local = new THREE.Box3();
      for (const part of record.parts.values()) for (const triangle of part.triangles) for (const vertex of [triangle.a, triangle.b, triangle.c]) {
        const point = vertex.clone().applyMatrix4(root); local.expandByPoint(point);
        assert.ok(Math.hypot(point.x, point.z) <= fixture.radius + EPSILON);
      }
      assertBounds(local, { min: [-fixture.radius, 0, -fixture.radius], max: [fixture.radius, fixture.height, fixture.radius] });
    }
    dispose(group);
  }
});

test('construction is deterministic, does not mutate inputs, and independently owns only reachable resources', () => {
  const input = structuredClone(placements), snapshot = structuredClone(input), allocated = new Set();
  const tracked = { ...THREE };
  for (const name of ['BufferGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
    tracked[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
  const first = harborSilos(tracked, input), second = harborSilos(THREE, input);
  assert.deepEqual(input, snapshot);
  assert.deepEqual(first.userData, second.userData);
  assert.deepEqual(allocated, new Set([...resources(first), ...first.children]));
  assert.equal(resources(first).size, 6);
  assert.ok([...resources(first)].every(resource => !resources(second).has(resource)));
  for (const [i, mesh] of first.children.entries()) {
    const other = second.children[i];
    assert.deepEqual(mesh.geometry.attributes.position.array, other.geometry.attributes.position.array);
    assert.deepEqual(mesh.geometry.attributes.normal.array, other.geometry.attributes.normal.array);
    assert.deepEqual(mesh.instanceMatrix.array, other.instanceMatrix.array);
    assert.equal(mesh.material.color.getHex(), other.material.color.getHex());
  }
  input[0].position[0] = 99; input[1].height = 50;
  assert.deepEqual(first.userData.fixtures, snapshot);
  const events = [new Map(), new Map()];
  for (const [i, group] of [first, second].entries()) for (const resource of [...resources(group), ...group.children])
    resource.addEventListener('dispose', () => events[i].set(resource, (events[i].get(resource) ?? 0) + 1));
  dispose(first);
  assert.equal(events[0].size, 9); assert.equal(events[1].size, 0);
  inspect(second); dispose(second);
  assert.equal(events[1].size, 9);
  assert.ok(events.every(map => [...map.values()].every(count => count === 1)));
});

test('bad input fails before resource allocation, including sparse arrays and nonrepresentable sizes', () => {
  const guarded = { ...THREE };
  for (const name of ['Group', 'BufferGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
    guarded[name] = class { constructor() { assert.fail('allocated before validating inputs'); } };
  const fixture = placements[0];
  const invalid = [undefined, null, {}, [], [null], Array(1), [{}],
    ...[0, -1, NaN, Infinity, Number.MIN_VALUE, 1e100, '1', null].flatMap(value =>
      ['radius', 'height'].map(key => [{ ...fixture, [key]: value }])),
    ...[null, [0, 0], [0, , 0], [0, NaN, 0], [1e100, 0, 0], ['0', 0, 0]].map(position => [{ ...fixture, position }]),
    ...[null, NaN, Infinity, '0'].map(rotation => [{ ...fixture, rotation }])];
  for (const fixtures of invalid) assert.throws(() => harborSilos(guarded, fixtures), /[Hh]arbor silo/);
  for (const options of [null, [], 2, { detail: 'yes' }, { detail: null }])
    assert.throws(() => harborSilos(guarded, placements, options), /[Hh]arbor silos/);
  assert.throws(() => harborSilos(null, placements), /THREE/);
  assert.throws(() => harborSilos({}, placements), /THREE/);
});
