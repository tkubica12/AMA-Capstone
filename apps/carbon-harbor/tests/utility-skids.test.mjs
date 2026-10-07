import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { utilitySkids } from '../src/utility-skids.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const unit = { position: [0, 0, 0], width: 1, height: 1, depth: 1 };
const placements = [
  { position: [-7.8, .125, -5.4], width: .40, height: .28, depth: .24 },
  { position: [11.4, .125, -7.6], width: .54, height: .34, depth: .31, rotation: Math.PI / 2 },
  { position: [-2, -.3, 4], width: 1.2, height: .5, depth: .6, rotation: -.73 },
];
const close = (actual, expected, epsilon = 2e-6) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);
const checkPoint = (actual, expected, epsilon) => actual.forEach((value, axis) => close(value, expected[axis], epsilon));
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const triangleCount = group => group.children.reduce((sum, mesh) =>
  sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * mesh.count, 0);
const placementMatrix = fixture => new THREE.Matrix4().compose(
  new THREE.Vector3(...fixture.position),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), fixture.rotation ?? 0),
  new THREE.Vector3(1, 1, 1),
);
function actualPart(group, part) {
  const mesh = group.getObjectByName(part.meshName), matrix = new THREE.Matrix4();
  mesh.getMatrixAt(part.instanceIndex, matrix);
  const vertices = Array.from({ length: mesh.geometry.attributes.position.count }, (_, index) =>
    new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, index).applyMatrix4(matrix));
  return { mesh, matrix, vertices, bounds: new THREE.Box3().setFromPoints(vertices) };
}
function assertInside(group, part, point) {
  const { mesh, matrix } = actualPart(group, part);
  const local = new THREE.Vector3(...point).applyMatrix4(matrix.invert());
  const positions = mesh.geometry.attributes.position, indices = mesh.geometry.index;
  for (let offset = 0; offset < indices.count; offset += 3) {
    const [a, b, c] = [0, 1, 2].map(i => new THREE.Vector3().fromBufferAttribute(positions, indices.getX(offset + i)));
    const normal = b.sub(a).cross(c.sub(a)).normalize();
    assert.ok(normal.dot(local.clone().sub(a)) <= .0003, `${part.role} misses ${point}`);
  }
}

test('finite real geometry, valid normals and nondegenerate transformed triangles meet strict budgets', () => {
  for (const detail of [false, true]) {
    const group = utilitySkids(THREE, placements, { detail });
    assert.equal(group.name, 'utility-skids'); assert.equal(group.userData.assetFamily, 'utility-skids-v1');
    assert.equal(group.userData.illustrative, true);
    assert.equal(group.children.length, 4); assert.ok(group.children.length <= 7);
    assert.equal(triangleCount(group), placements.length * (detail ? 312 : 240));
    assert.ok(triangleCount(group) <= placements.length * 1800);
    assert.equal(new Set(group.children.map(mesh => mesh.geometry)).size, 1);
    for (const mesh of group.children) {
      assert.equal(mesh.isInstancedMesh, true); assert.equal(mesh.geometry.groups.length, 0);
      assert.equal(mesh.userData.parts.length, mesh.count); assert.ok(mesh.count > 0);
      assert.equal(mesh.material.map, null); assert.equal(mesh.material.transparent, false);
      assert.ok(mesh.material.roughness >= .7);
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      for (const attribute of Object.values(mesh.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
      const { position, normal } = mesh.geometry.attributes, index = mesh.geometry.index;
      assert.equal(index.count % 3, 0);
      assert.ok(index.array.every(i => Number.isInteger(i) && i >= 0 && i < position.count));
      for (let i = 0; i < normal.count; i++) close(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)), 1);
    }
    for (const part of group.userData.parts) {
      const { mesh, vertices, matrix } = actualPart(group, part);
      assert.ok(matrix.determinant() > 0);
      const index = mesh.geometry.index;
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map(offset => vertices[index.getX(i + offset)]);
        assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() > 1e-24, part.role);
      }
    }
    group.dispose();
  }
});

test('actual vertices and derived bounds obey bottom-center dimensions and arbitrary Y rotations', () => {
  for (const detail of [false, true]) for (const rotation of [0, Math.PI / 2, -.61, 2.18]) {
    const fixtures = [unit, ...placements].map(fixture => ({ ...fixture, rotation }));
    const group = utilitySkids(THREE, fixtures, { detail });
    const allBounds = new THREE.Box3();
    for (let fixtureIndex = 0; fixtureIndex < fixtures.length; fixtureIndex++) {
      const fixture = fixtures[fixtureIndex], inverse = placementMatrix(fixture).invert();
      const local = new THREE.Box3(), world = new THREE.Box3();
      for (const part of group.userData.parts.filter(part => part.fixtureIndex === fixtureIndex)) {
        const { matrix, vertices } = actualPart(group, part);
        const expected = placementMatrix(fixture).multiply(new THREE.Matrix4().fromArray(part.localMatrix));
        matrix.elements.forEach((value, axis) => close(value, expected.elements[axis]));
        for (const vertex of vertices) {
          allBounds.expandByPoint(vertex); world.expandByPoint(vertex);
          local.expandByPoint(vertex.clone().applyMatrix4(inverse));
        }
      }
      const expectedMin = [-fixture.width / 2, 0, -fixture.depth / 2];
      const expectedMax = [fixture.width / 2, fixture.height, fixture.depth / 2];
      checkPoint(local.min.toArray(), expectedMin); checkPoint(local.max.toArray(), expectedMax);
      checkPoint(group.userData.fixtureBounds[fixtureIndex].local.min, expectedMin);
      checkPoint(group.userData.fixtureBounds[fixtureIndex].local.max, expectedMax);
      assert.deepEqual(group.userData.fixtureBounds[fixtureIndex].world, { min: world.min.toArray(), max: world.max.toArray() });
      close(world.min.y, fixture.position[1]); close(world.max.y, fixture.position[1] + fixture.height);
      const ex = (Math.abs(Math.cos(rotation)) * fixture.width + Math.abs(Math.sin(rotation)) * fixture.depth) / 2;
      const ez = (Math.abs(Math.sin(rotation)) * fixture.width + Math.abs(Math.cos(rotation)) * fixture.depth) / 2;
      close(world.min.x, fixture.position[0] - ex); close(world.max.x, fixture.position[0] + ex);
      close(world.min.z, fixture.position[2] - ez); close(world.max.z, fixture.position[2] + ez);
    }
    assert.deepEqual(group.userData.bounds, { min: allBounds.min.toArray(), max: allBounds.max.toArray() });
    group.dispose();
  }
});

test('every contact lies inside both actual solids and every component has a grounded support path', () => {
  for (const detail of [false, true]) {
    const group = utilitySkids(THREE, placements, { detail });
    for (let fixtureIndex = 0; fixtureIndex < placements.length; fixtureIndex++) {
      const parts = group.userData.parts.filter(part => part.fixtureIndex === fixtureIndex);
      const roles = new Map(parts.map(part => [part.role, part]));
      const grounded = new Set(['ground']);
      for (const part of parts) {
        assert.ok(part.contacts.length > 0);
        for (const contact of part.contacts) {
          assertInside(group, part, contact.worldPoint);
          const expected = new THREE.Vector3(...contact.point).applyMatrix4(placementMatrix(placements[fixtureIndex]));
          checkPoint(contact.worldPoint, expected.toArray(), 1e-12);
          if (contact.supportRole === 'ground') {
            assert.equal(part.role, 'plinth'); close(contact.worldPoint[1], placements[fixtureIndex].position[1]);
            close(actualPart(group, part).bounds.min.y, placements[fixtureIndex].position[1]);
          } else {
            assert.ok(roles.has(contact.supportRole)); assertInside(group, roles.get(contact.supportRole), contact.worldPoint);
          }
        }
      }
      for (let pass = 0; pass < parts.length; pass++)
        for (const part of parts) if (part.contacts.some(contact => grounded.has(contact.supportRole))) grounded.add(part.role);
      assert.equal(grounded.size, parts.length + 1);
    }
    group.dispose();
  }
});

test('panels close the shell, service face is recessed and vent blades seat between real frame members', () => {
  for (const detail of [false, true]) {
    const group = utilitySkids(THREE, [unit], { detail });
    const parts = new Map(group.userData.parts.map(part => [part.role, actualPart(group, part)]));
    const panel = parts.get('service-panel').bounds, frame = parts.get('front-mullion').bounds;
    assert.ok(panel.max.z < frame.max.z - .03);
    if (detail) assert.ok(parts.get('panel-handle').bounds.max.z < frame.max.z);
    const vent = parts.get('vent-backing').bounds;
    assert.ok(vent.max.z < panel.max.z);
    const louvers = [...parts].filter(([role]) => role.startsWith('vent-louver-'));
    assert.equal(louvers.length, detail ? 6 : 3);
    for (const [, louver] of louvers) {
      assert.ok(louver.bounds.intersectsBox(frame));
      assert.ok(louver.bounds.intersectsBox(parts.get('front-jamb-right').bounds));
      assert.ok(louver.bounds.max.z < parts.get('rain-canopy').bounds.max.z);
    }
    group.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster();
    // Sample through the interior to detect missing panels/walls, rather than
    // accepting closure inferred from role names or the outer bounding box.
    for (const x of [-.30, -.10, .05, .18, .28]) for (const y of [.32, .48, .68, .81]) {
      raycaster.set(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1));
      const hit = raycaster.intersectObjects(group.children, false)[0];
      assert.ok(hit && hit.point.z > .32 && hit.point.z < .42, `unclosed front at ${x},${y}`);
      raycaster.set(new THREE.Vector3(x, y, -2), new THREE.Vector3(0, 0, 1));
      close(raycaster.intersectObjects(group.children, false)[0].point.z, -.39);
    }
    for (const sign of [-1, 1]) {
      raycaster.set(new THREE.Vector3(sign * 2, .56, 0), new THREE.Vector3(-sign, 0, 0));
      close(raycaster.intersectObjects(group.children, false)[0].point.x, sign * .43);
    }
    // Rays originate inside the enclosure; two-sided queries confirm the pan/lid.
    group.children.forEach(mesh => { mesh.material.side = THREE.DoubleSide; });
    raycaster.set(new THREE.Vector3(0, .5, 0), new THREE.Vector3(0, -1, 0));
    close(raycaster.intersectObjects(group.children, false)[0].point.y, .24);
    raycaster.set(new THREE.Vector3(0, .5, 0), new THREE.Vector3(0, 1, 0));
    close(raycaster.intersectObjects(group.children, false)[0].point.y, .915);
    group.dispose();
  }
});

test('coarse/detail preserve envelope, plinth, shell and geometry-backed sockets', () => {
  const coarse = utilitySkids(THREE, placements, { detail: false }), detailed = utilitySkids(THREE, placements);
  assert.deepEqual(coarse.userData.attachments, detailed.userData.attachments);
  assert.deepEqual(coarse.userData.bounds, detailed.userData.bounds);
  assert.deepEqual(coarse.userData.fixtureBounds, detailed.userData.fixtureBounds);
  const structural = group => group.userData.parts.filter(part =>
    !part.role.startsWith('vent-louver-') && !part.role.startsWith('panel-hinge-') && part.role !== 'panel-handle')
    .map(({ fixtureIndex, role, localMatrix, contacts }) => ({ fixtureIndex, role, localMatrix, contacts }));
  assert.deepEqual(structural(coarse), structural(detailed));
  for (const group of [coarse, detailed]) for (const attachment of group.userData.attachments) {
    const roles = new Map(group.userData.parts.filter(part => part.fixtureIndex === attachment.fixtureIndex)
      .map(part => [part.role, part]));
    const sockets = {
      ground: 'plinth', mountLeft: 'skid-left', mountRight: 'skid-right', enclosureBase: 'enclosure-pan',
      servicePanel: 'service-panel', ventilation: 'vent-backing', canopyTop: 'rain-canopy',
    };
    for (const [name, role] of Object.entries(sockets)) {
      assertInside(group, roles.get(role), attachment[name]);
      const point = new THREE.Vector3(...attachment.local[name]).applyMatrix4(placementMatrix(placements[attachment.fixtureIndex]));
      checkPoint(attachment[name], point.toArray(), 1e-12);
    }
    assert.deepEqual(attachment.ground, placements[attachment.fixtureIndex].position);
  }
  coarse.dispose(); detailed.dispose();
});

test('batching remains four draw objects across many fixtures; inputs and construction are deterministic', () => {
  const fixtures = Array.from({ length: 25 }, (_, i) => ({
    ...placements[i % placements.length], position: [i * .6, .125, 0], note: { index: i },
  }));
  const expected = structuredClone(fixtures);
  for (const detail of [false, true]) {
    const first = utilitySkids(THREE, fixtures, { detail }), second = utilitySkids(THREE, fixtures, { detail });
    assert.equal(first.children.length, 4);
    assert.equal(triangleCount(first), fixtures.length * (detail ? 312 : 240));
    assert.deepEqual(first.userData, second.userData);
    first.children.forEach((mesh, index) => {
      assert.deepEqual(mesh.instanceMatrix.array, second.children[index].instanceMatrix.array);
      assert.deepEqual(mesh.geometry.attributes.position.array, second.children[index].geometry.attributes.position.array);
      assert.equal(mesh.material.color.getHex(), second.children[index].material.color.getHex());
    });
    assert.deepEqual(fixtures, expected);
    first.userData.fixtures[0].note.index = -1; first.userData.fixtures[0].position[0] = -9;
    assert.deepEqual(fixtures, expected); assert.deepEqual(second.userData.fixtures, expected);
    first.dispose(); second.dispose();
  }
  const input = structuredClone(placements), group = utilitySkids(THREE, input);
  input[0].width = 100; input[0].position[0] = 900;
  assert.deepEqual(group.userData.fixtures, placements); group.dispose();
});

test('all allocations are used, resources are isolated, and owned disposal is complete and idempotent', () => {
  for (const detail of [false, true]) {
    const allocated = [], disposed = new Map(), tracked = { ...THREE };
    for (const name of ['BoxGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
      tracked[name] = class extends THREE[name] {
        constructor(...args) {
          super(...args); allocated.push(this);
          this.addEventListener('dispose', () => disposed.set(this, (disposed.get(this) ?? 0) + 1));
        }
      };
    const first = utilitySkids(tracked, [unit], { detail }), second = utilitySkids(THREE, [unit], { detail });
    const owned = resources(first), others = resources(second);
    assert.equal(allocated.length, 9);
    assert.ok(allocated.every(resource => owned.has(resource) || first.children.includes(resource)));
    assert.equal(disposed.size, 0); assert.ok([...owned].every(resource => !others.has(resource)));
    let otherDisposals = 0;
    others.forEach(resource => resource.addEventListener('dispose', () => otherDisposals++));
    // Removing a mesh or attaching a foreign object must not change ownership.
    first.remove(first.children[0]); first.add(new THREE.Object3D());
    first.dispose(); first.dispose();
    assert.equal(first.userData.disposed, true); assert.equal(disposed.size, allocated.length);
    assert.ok([...disposed.values()].every(count => count === 1)); assert.equal(otherDisposals, 0);
    second.dispose(); assert.equal(otherDisposals, others.size);
  }
});

test('invalid inputs reject before any resources are allocated, including unrepresentable positions', () => {
  let allocations = 0;
  const tracked = { ...THREE };
  for (const name of ['Group', 'BoxGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
    tracked[name] = class extends THREE[name] { constructor(...args) { super(...args); allocations++; } };
  const invalid = [undefined, null, {}, [], [null], [undefined], [{}], Array(1),
    [{ ...unit, position: [0, 0] }], [{ ...unit, position: [0, 0, 0, 0] }],
    [{ ...unit, position: Array(3) }], [{ ...unit, position: [0, NaN, 0] }],
    [{ ...unit, position: [Infinity, 0, 0] }], [{ ...unit, position: ['0', 0, 0] }],
    [{ ...unit, position: [1e30, 0, 0] }], [{ ...unit, width: 9 }],
    [{ ...unit, rotation: Infinity }], [{ ...unit, rotation: null }], [{ ...unit, rotation: '0' }]];
  for (const key of ['width', 'height', 'depth']) for (const value of [undefined, 0, -1, NaN, Infinity, '1', 1e-9, 1e9])
    invalid.push([{ ...unit, [key]: value }]);
  for (const fixtures of invalid) assert.throws(() => utilitySkids(tracked, fixtures), /utility skid/i);
  assert.throws(() => utilitySkids(tracked, [unit, null]), /utility skid/i);
  for (const detail of [null, 0, 'true']) assert.throws(() => utilitySkids(tracked, [unit], { detail }), /boolean detail/);
  assert.throws(() => utilitySkids(null, [unit]), /THREE/);
  assert.throws(() => utilitySkids({}, [unit]), /THREE/);
  assert.equal(allocations, 0);
});

test('supported scale extremes keep real nondegenerate geometry and accurate local envelopes', () => {
  for (const size of [1e-4, .002, 1000]) for (const detail of [false, true]) {
    const fixture = { position: [0, 0, 0], width: size, height: size, depth: size, rotation: .37 };
    const group = utilitySkids(THREE, [fixture], { detail });
    for (const part of group.userData.parts) {
      const { matrix, mesh, vertices } = actualPart(group, part);
      assert.ok(matrix.elements.every(Number.isFinite)); assert.ok(matrix.determinant() > 0);
      const index = mesh.geometry.index;
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map(offset => vertices[index.getX(i + offset)]);
        const areaSquared = b.clone().sub(a).cross(c.clone().sub(a)).lengthSq();
        assert.ok(Number.isFinite(areaSquared) && areaSquared > 0, `${size}: ${part.role}`);
      }
    }
    checkPoint(group.userData.fixtureBounds[0].local.min, [-size / 2, 0, -size / 2], size * 1e-12);
    checkPoint(group.userData.fixtureBounds[0].local.max, [size / 2, size, size / 2], size * 1e-12);
    group.dispose();
  }
});
