import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { roofFixtures } from '../src/roof-fixtures.mjs';
const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const unit = { kind: 'vent', position: [0, 0, 0], width: 1, depth: 1, height: 1 };
const consumers = [
  { name: 'bulk-office', position: [-1.39, .6045, .22], width: .11, depth: .13, height: .07 },
  { name: 'terminal-warehouse', position: [-1.75, .595, -2.59], width: .18, depth: .13, height: .04 },
  // Coastal ridges are .125 + wall height + .2. Flat fixture pads need a site adapter on these pitched roofs.
  { name: 'coastal-large', position: [-7.1, .845, -6.7], width: .26, depth: .22, height: .10 },
  { name: 'coastal-small', position: [12.3, .745, -8.35], width: .22, depth: .18, height: .08 },
];
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const dispose = group => {
  group.children.forEach(mesh => mesh.dispose());
  resources(group).forEach(resource => resource.dispose());
};
const triangleCount = group => group.children.reduce((sum, mesh) =>
  sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * mesh.count, 0);
const close = (actual, expected, epsilon = 2e-6) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);
const fixtureMatrix = fixture => new THREE.Matrix4().compose(
  new THREE.Vector3(...fixture.position),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), fixture.rotation ?? 0),
  new THREE.Vector3(fixture.width, fixture.height, fixture.depth),
);
function parts(group, fixtureIndex = 0) {
  const result = new Map();
  for (const mesh of group.children) mesh.userData.parts.forEach((entry, index) => {
    if (entry.fixtureIndex !== fixtureIndex) return;
    const matrix = new THREE.Matrix4().fromArray(entry.localMatrix);
    const bounds = new THREE.Box3();
    for (let vertex = 0; vertex < mesh.geometry.attributes.position.count; vertex++)
      bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, vertex).applyMatrix4(matrix));
    result.set(entry.part, { bounds, mesh, index, matrix });
  });
  return result;
}
test('unit and actual consumer fixtures meet exact rotated bounds in both kinds and detail tiers', () => {
  for (const input of [unit, ...consumers]) for (const kind of ['vent', 'exhaust'])
    for (const detail of [false, true]) for (const rotation of [0, Math.PI / 2, -.63]) {
      const fixture = { ...input, kind, rotation };
      const group = roofFixtures(THREE, [fixture], { detail });
      assert.equal(group.name, 'roof-fixtures'); assert.equal(group.userData.assetFamily, 'roof-fixtures-v1');
      assert.equal(group.userData.illustrative, true);
      assert.deepEqual(group.userData.attachments[0].roof, fixture.position);
      assert.deepEqual(group.userData.attachments[0].bounds, {
        min: [-fixture.width / 2, 0, -fixture.depth / 2], max: [fixture.width / 2, fixture.height, fixture.depth / 2],
      });
      const root = fixtureMatrix(fixture), inverse = root.clone().invert(), localBounds = new THREE.Box3();
      const worldBounds = new THREE.Box3();
      for (const mesh of group.children) for (let instance = 0; instance < mesh.count; instance++) {
        const matrix = new THREE.Matrix4(); mesh.getMatrixAt(instance, matrix);
        assert.ok(matrix.determinant() > 0); assert.ok(matrix.elements.every(Number.isFinite));
        const metadata = mesh.userData.parts[instance];
        assert.equal(metadata.fixtureIndex, 0);
        const expectedMatrix = root.clone().multiply(new THREE.Matrix4().fromArray(metadata.localMatrix));
        matrix.elements.forEach((value, index) => close(value, expectedMatrix.elements[index]));
        for (let vertex = 0; vertex < mesh.geometry.attributes.position.count; vertex++) {
          const world = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, vertex).applyMatrix4(matrix);
          worldBounds.expandByPoint(world); localBounds.expandByPoint(world.clone().applyMatrix4(inverse));
        }
      }
      localBounds.min.toArray().forEach((value, axis) => close(value, [-.5, 0, -.5][axis], 3e-5));
      localBounds.max.toArray().forEach((value, axis) => close(value, [.5, 1, .5][axis], 3e-5));
      const extentX = (Math.abs(Math.cos(rotation)) * fixture.width + Math.abs(Math.sin(rotation)) * fixture.depth) / 2;
      const extentZ = (Math.abs(Math.sin(rotation)) * fixture.width + Math.abs(Math.cos(rotation)) * fixture.depth) / 2;
      close(worldBounds.min.x, fixture.position[0] - extentX); close(worldBounds.max.x, fixture.position[0] + extentX);
      close(worldBounds.min.z, fixture.position[2] - extentZ); close(worldBounds.max.z, fixture.position[2] + extentZ);
      close(worldBounds.min.y, fixture.position[1]); close(worldBounds.max.y, fixture.position[1] + fixture.height);
      const pad = parts(group).get('roof-contact-pad').bounds;
      close(pad.min.y, 0); close(pad.max.y, .04);
      assert.ok(triangleCount(group) <= (detail ? 1500 : 600)); assert.ok(group.children.length <= 8);
      dispose(group);
    }
});
test('all primitives have finite unit normals, valid indices and nondegenerate triangle faces', () => {
  for (const detail of [false, true]) {
    const group = roofFixtures(THREE, ['vent', 'exhaust'].map(kind => ({ ...unit, kind })), { detail });
    for (const mesh of group.children) {
      assert.equal(mesh.isInstancedMesh, true); assert.equal(mesh.geometry.groups.length, 0);
      for (const attribute of Object.values(mesh.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
      const { position, normal } = mesh.geometry.attributes;
      for (let i = 0; i < normal.count; i++) close(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)), 1, 1e-5);
      const index = mesh.geometry.index;
      if (index) assert.ok(index.array.every(value => Number.isInteger(value) && value >= 0 && value < position.count));
      const vertex = i => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i) : i);
      for (let i = 0; i < (index?.count ?? position.count); i += 3) {
        const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-16, `${mesh.name} face ${i / 3}`);
      }
      assert.ok(mesh.material.roughness >= .6); assert.equal(mesh.material.map, null);
    }
    dispose(group);
  }
});
test('housing openings are recessed behind real louvers, and all parts have a contact path to the roof', () => {
  for (const kind of ['vent', 'exhaust']) for (const detail of [false, true]) {
    const group = roofFixtures(THREE, [{ ...unit, kind }], { detail }), entries = parts(group);
    const connected = new Set(['roof-contact-pad']);
    for (let pass = 0; pass < entries.size; pass++) for (const [name, part] of entries) {
      if ([...connected].some(anchor => entries.get(anchor).bounds.clone().expandByScalar(1e-6).intersectsBox(part.bounds)))
        connected.add(name);
    }
    assert.equal(connected.size, entries.size, `disconnected ${kind} pieces`);
    if (kind === 'vent') {
      assert.ok(entries.get('housing-pan').bounds.min.y > entries.get('curb-flashing').bounds.max.y);
      for (const sign of [-1, 1]) {
        const inlet = entries.get('inlet-interior').bounds;
        const louvers = [...entries].filter(([name]) => name.startsWith(`inlet-louver-${sign}-`)).map(([, entry]) => entry.bounds);
        assert.equal(louvers.length, detail ? 3 : 2);
        for (const louver of louvers) {
          assert.ok(sign > 0 ? louver.min.z > inlet.max.z + .01 : louver.max.z < inlet.min.z - .01);
          for (const side of [-1, 1]) assert.ok(louver.intersectsBox(entries.get(`housing-side-${side}`).bounds));
        }
        for (let i = 1; i < louvers.length; i++) assert.ok(louvers[i].min.y > louvers[i - 1].max.y);
      }
    } else {
      const neck = entries.get('neck').bounds, cap = entries.get('rain-cap').bounds;
      assert.ok(cap.min.y > neck.max.y + .05);
      for (const sign of [-1, 1]) {
        const support = entries.get(`cap-support-${sign}`).bounds;
        assert.ok(support.intersectsBox(neck)); assert.ok(support.intersectsBox(cap));
        // Supports overlap the tube's annular wall rather than merely its hollow bounding box.
        assert.ok(Math.max(Math.abs(support.min.x), Math.abs(support.max.x)) > .21 * .82);
        assert.ok(Math.min(Math.abs(support.min.x), Math.abs(support.max.x)) < .21);
      }
    }
    dispose(group);
  }
});
test('exhaust neck stays circular for non-square consumer footprints', () => {
  for (const input of consumers) for (const detail of [false, true]) {
    const fixture = { ...input, kind: 'exhaust' }, group = roofFixtures(THREE, [fixture], { detail });
    const neck = parts(group).get('neck').bounds.getSize(new THREE.Vector3());
    close(neck.x * fixture.width, neck.z * fixture.depth);
    dispose(group);
  }
});
test('mixed assemblies reuse scoped batches and retain cloned input and part metadata', () => {
  for (const detail of [false, true]) {
    const input = Array.from({ length: 20 }, (_, i) => ({ ...unit, kind: i % 2 ? 'exhaust' : 'vent', position: [i, .6, 0] }));
    const expected = structuredClone(input), group = roofFixtures(THREE, input, { detail });
    input[0].position[0] = 900; input[1].width = 100;
    assert.deepEqual(group.userData.fixtures, expected); assert.deepEqual(group.userData.attachments[0].roof, expected[0].position);
    assert.ok(group.children.length <= 8); assert.ok(group.children.every(mesh => mesh.count > 1));
    for (let i = 0; i < expected.length; i++) assert.ok(parts(group, i).has('roof-contact-pad'));
    const boxes = group.children.filter(mesh => mesh.name.startsWith('roof-box-'));
    assert.ok(boxes.every(mesh => mesh.geometry === boxes[0].geometry));
    assert.ok(triangleCount(group) <= expected.length * (detail ? 1500 : 600));
    dispose(group);
  }
});
test('owned resources are isolated and all allocated resources are either returned or disposed unused', () => {
  for (const detail of [false, true]) for (const kind of ['vent', 'exhaust']) {
    const created = [], freed = new Set(), tracked = { ...THREE };
    for (const name of ['BoxGeometry', 'ExtrudeGeometry', 'LatheGeometry', 'MeshStandardMaterial']) {
      tracked[name] = class extends THREE[name] {
        constructor(...args) {
          super(...args); created.push(this); this.addEventListener('dispose', () => freed.add(this));
        }
      };
    }
    const first = roofFixtures(tracked, [{ ...unit, kind }], { detail });
    const second = roofFixtures(THREE, [{ ...unit, kind }], { detail });
    const a = resources(first), b = resources(second);
    assert.ok([...a].every(resource => !b.has(resource)));
    assert.ok(created.every(resource => a.has(resource) !== freed.has(resource)));
    let secondDisposals = 0, meshDisposals = 0;
    b.forEach(resource => resource.addEventListener('dispose', () => secondDisposals++));
    first.children.forEach(mesh => mesh.addEventListener('dispose', () => meshDisposals++));
    dispose(first); assert.equal(meshDisposals, first.children.length);
    assert.equal(freed.size, created.length); assert.equal(secondDisposals, 0);
    dispose(second); assert.equal(secondDisposals, b.size);
  }
});
test('invalid descriptors fail explicitly before allocating resources', () => {
  let allocations = 0;
  const tracked = { ...THREE, Group: class extends THREE.Group { constructor() { super(); allocations++; } } };
  const invalid = [null, undefined, [], {}, [null], [undefined], [{}], [{ ...unit, kind: 'fan' }],
    [{ ...unit, position: [0, 0] }], [{ ...unit, position: [0, NaN, 0] }], [{ ...unit, position: Array(3) }],
    [{ ...unit, position: [0, '0', 0] }], [{ ...unit, rotation: Infinity }], [{ ...unit, rotation: '0' }]];
  for (const key of ['width', 'depth', 'height']) for (const value of [0, -1, NaN, Infinity, '1', undefined])
    invalid.push([{ ...unit, [key]: value }]);
  for (const input of invalid) assert.throws(() => roofFixtures(tracked, input), /roof fixture/i);
  for (const detail of [null, 0, 'true']) assert.throws(() => roofFixtures(tracked, [unit], { detail }), /detail/);
  assert.equal(allocations, 0);
});
