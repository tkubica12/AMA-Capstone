import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { secondaryQuay } from '../src/secondary-quay.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const epsilon = 2e-6;
const close = (a, b, tolerance = epsilon) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
const vectorClose = (actual, expected) => expected.forEach((value, axis) => close(actual[axis], value));

function actualParts(group) {
  group.updateMatrixWorld(true);
  return new Map(group.userData.parts.map(record => {
    const mesh = group.getObjectByName(record.meshName), matrix = new THREE.Matrix4();
    assert.ok(mesh, record.id);
    if (mesh.isInstancedMesh) { mesh.getMatrixAt(record.instanceIndex, matrix); matrix.premultiply(mesh.matrixWorld); }
    else matrix.copy(mesh.matrixWorld);
    const position = mesh.geometry.attributes.position, index = mesh.geometry.index;
    const vertices = Array.from({ length: position.count }, (_, i) =>
      new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
    const triangles = [], start = record.indexStart ?? 0, end = start + (record.indexCount ?? index.count);
    for (let offset = start; offset < end; offset += 3)
      triangles.push(new THREE.Triangle(...[0, 1, 2].map(i => vertices[index.getX(offset + i)])));
    return [record.id, {
      ...record, mesh, matrix, triangles,
      bounds: new THREE.Box3().setFromPoints(triangles.flatMap(triangle => [triangle.a, triangle.b, triangle.c])),
    }];
  }));
}

function contains(part, point) {
  const p = new THREE.Vector3(...point), closest = new THREE.Vector3();
  if (!part.bounds.clone().expandByScalar(epsilon).containsPoint(p)) return false;
  if (part.triangles.some(triangle => triangle.closestPointToPoint(p, closest).distanceTo(p) <= epsilon)) return true;
  let angle = 0;
  for (const triangle of part.triangles) {
    const a = triangle.a.clone().sub(p), b = triangle.b.clone().sub(p), c = triangle.c.clone().sub(p);
    angle += 2 * Math.atan2(a.dot(b.clone().cross(c)),
      a.length() * b.length() * c.length() + a.dot(b) * c.length() + b.dot(c) * a.length() + c.dot(a) * b.length());
  }
  return Math.abs(Math.abs(angle) - 4 * Math.PI) < 1e-5;
}

function objects(group) {
  const meshes = [], resources = new Set();
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    meshes.push(mesh); resources.add(mesh.geometry); resources.add(mesh.material);
  });
  return { meshes, resources };
}

function surface(group, x, z) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, .8, z), new THREE.Vector3(0, -1, 0));
  const hit = ray.intersectObject(group, true)[0];
  assert.ok(hit, `missing surface ${x},${z}`);
  return hit.point.y;
}

for (const detail of [false, true]) {
  test(`${detail}: original pier/access transforms and bounds, finite outward solids and strict budgets`, () => {
    const group = secondaryQuay(THREE, { detail }), parts = actualParts(group), { meshes, resources } = objects(group);
    assert.equal(group.name, 'secondary-quay'); assert.equal(group.userData.illustrative, true);
    const pier = group.getObjectByName('district-secondary-quay'), access = group.getObjectByName('district-secondary-quay-access');
    assert.ok(pier.isMesh && !pier.isInstancedMesh);
    vectorClose(pier.position.toArray(), [-10.6, -.005, -1.59]);
    vectorClose(access.position.toArray(), [-10.6, .119, -2.9]);
    for (const [mesh, min, max] of [
      [pier, [-11.125, -.13, -2.415], [-10.075, .12, -.765]],
      [access, [-11.125, .113, -3.475], [-10.075, .125, -2.325]],
    ]) {
      const bounds = new THREE.Box3().setFromObject(mesh);
      vectorClose(bounds.min.toArray(), min); vectorClose(bounds.max.toArray(), max);
      vectorClose(mesh.scale.toArray(), [1, 1, 1]);
    }
    let triangles = 0, instances = 0;
    for (const mesh of meshes) {
      assert.ok(mesh.visible && mesh.castShadow && mesh.receiveShadow);
      assert.equal(mesh.geometry.groups.length, 0);
      assert.equal(mesh.material.transparent, false); assert.equal(mesh.material.map, null);
      for (const attribute of Object.values(mesh.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
      assert.ok(mesh.geometry.index.array.every(i => Number.isInteger(i) && i >= 0 && i < mesh.geometry.attributes.position.count));
      const normal = mesh.geometry.attributes.normal;
      for (let i = 0; i < normal.count; i++) close(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)), 1);
      if (mesh.isInstancedMesh) assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      triangles += mesh.geometry.index.count / 3 * (mesh.isInstancedMesh ? mesh.count : 1);
      instances += mesh.isInstancedMesh ? mesh.count : 1;
    }
    const bounds = new THREE.Box3();
    for (const part of parts.values()) {
      bounds.union(part.bounds); assert.ok(part.matrix.determinant() > 0);
      let volume = 0;
      for (const triangle of part.triangles) {
        assert.ok(triangle.getArea() > 1e-12, `${part.id} degenerate`);
        volume += triangle.a.dot(triangle.b.clone().cross(triangle.c)) / 6;
      }
      assert.ok(volume > 1e-12, `${part.id} inward or open: ${volume}`);
      assert.ok(part.bounds.min.x >= -11.125 - epsilon && part.bounds.max.x <= -10.075 + epsilon, part.id);
      assert.ok(part.bounds.min.z >= -3.475 - epsilon && part.bounds.max.z <= -.765 + epsilon, part.id);
      assert.ok(part.bounds.max.y <= .8 && part.bounds.min.y >= -.13 - epsilon, part.id);
    }
    assert.equal(meshes.length, 10); assert.ok(meshes.length <= 12); assert.ok(triangles <= 3000);
    assert.deepEqual(group.userData.budgets, {
      drawObjects: meshes.length, triangles, instances,
      geometries: new Set(meshes.map(mesh => mesh.geometry)).size,
      materials: new Set(meshes.map(mesh => mesh.material)).size,
    });
    assert.equal(resources.size, group.userData.budgets.geometries + group.userData.budgets.materials);
    vectorClose(group.userData.bounds.min, bounds.min.toArray()); vectorClose(group.userData.bounds.max, bounds.max.toArray());
    vectorClose(bounds.min.toArray(), [-11.125, -.13, -3.475]);
    vectorClose(bounds.max.toArray(), [-10.075, .36, -.765]);
    group.dispose();
  });

  test(`${detail}: every component has a triangle-proven connected support path to the pier`, () => {
    const group = secondaryQuay(THREE, { detail }), parts = actualParts(group);
    assert.equal(parts.size, group.userData.parts.length);
    const adjacency = new Map([...parts.keys()].map(id => [id, new Set()]));
    for (const { a, b, position } of group.userData.contacts) {
      assert.ok(parts.has(a) && parts.has(b));
      assert.ok(contains(parts.get(a), position), `${a} misses ${position}`);
      assert.ok(contains(parts.get(b), position), `${b} misses ${position}`);
      adjacency.get(a).add(b); adjacency.get(b).add(a);
    }
    const reached = new Set(['pier-toe']), pending = [...reached];
    while (pending.length) for (const next of adjacency.get(pending.pop()))
      if (!reached.has(next)) { reached.add(next); pending.push(next); }
    assert.deepEqual([...reached].sort(), [...parts.keys()].sort());
    for (const attachment of group.userData.attachments) {
      assert.ok(contains(parts.get(attachment.partId), attachment.position), attachment.name);
      close(Math.hypot(...attachment.normal), 1);
    }
    // Negative controls reject the recess and a point in a cylinder's AABB
    // corner: the evidence is not merely bounding-box intersection.
    assert.ok(!contains(parts.get('pier-wall'), [-10.6, 0, -.79]));
    assert.ok(!contains(parts.get('bollard-post-0'), [-10.95, .166, -.985]));
    group.dispose();
  });

  test(`${detail}: actual road/deck surfaces join continuously and central access stays clear`, () => {
    const group = secondaryQuay(THREE, { detail }), parts = actualParts(group);
    const profile = [[-3.475, .12], [-3.365, .125], [-2.515, .125], [-2.415, .12], [-2.325, .12]];
    assert.deepEqual(group.userData.accessProfile, profile);
    // Independent legacy road fixture, not an inferred parent socket.
    const road = new THREE.Mesh(new THREE.PlaneGeometry(40, .55), new THREE.MeshBasicMaterial());
    road.rotation.x = -Math.PI / 2; road.position.set(0, .12, -3.64); road.updateMatrixWorld(true);
    group.updateMatrixWorld(true);
    for (const x of [-10.88, -10.6, -10.32]) {
      for (let segment = 0; segment < profile.length - 1; segment++) {
        const [z0, y0] = profile[segment], [z1, y1] = profile[segment + 1];
        for (const t of [.0001, .25, .5, .75, .9999])
          close(surface(group, x, z0 + (z1 - z0) * t), y0 + (y1 - y0) * t);
      }
      close(surface(group, x, -3.475 + epsilon), surface(road, x, -3.475 + epsilon));
      for (const z of [-3.47, -3.42, -3.37]) {
        close(surface(road, x, z), .12);
        close(surface(group, x, z), .12 + (z + 3.475) / .11 * .005);
        assert.ok(surface(group, x, z) > surface(road, x, z) + .0001);
      }
      for (const z of [-2.41499, -2.37, -2.32501, -2.32499, -2, -1.6, -1.2, -.86])
        close(surface(group, x, z), .12);
      for (const [z, y] of profile.slice(1, -1)) {
        close(surface(group, x, z - .00001), y, .000001);
        close(surface(group, x, z + .00001), y, .000001);
      }
      const overlapRay = new THREE.Raycaster(new THREE.Vector3(x, .8, -2.37), new THREE.Vector3(0, -1, 0));
      const deckHits = overlapRay.intersectObject(group, true).filter(hit => Math.abs(hit.point.y - .12) < epsilon);
      assert.ok(deckHits.length > 0);
      assert.ok(deckHits.every(hit => hit.object.name === 'district-secondary-quay-access'), 'coplanar deck overlap');
    }
    const corridor = new THREE.Box3(new THREE.Vector3(-10.9, .136001, -3.475), new THREE.Vector3(-10.3, .8, -.853));
    for (const part of parts.values()) assert.ok(!corridor.intersectsBox(part.bounds), `blocked by ${part.id}`);
    // Cabinet service face opens toward the clear lane, not into the quay rim.
    const cabinet = group.getObjectByName('utility-skids');
    assert.equal(cabinet.userData.fixtures[0].rotation, Math.PI / 2);
    assert.ok(parts.get('cabinet-service-panel').bounds.max.x < corridor.min.x - .005);
    road.geometry.dispose(); road.material.dispose(); group.dispose();
  });

  test(`${detail}: rubbing pads are exposed, inset and supported; bollards leave a landing between them`, () => {
    const group = secondaryQuay(THREE, { detail }), parts = actualParts(group);
    for (const [index, x] of [-10.94, -10.26].entries()) {
      const pad = parts.get(`fender-pad-${index}`), mount = parts.get(`fender-mount-${index}`);
      assert.ok(pad.bounds.min.z < mount.bounds.max.z && mount.bounds.min.z < -.84);
      assert.ok(pad.bounds.max.z < -.765 && pad.bounds.max.z > -.78);
      assert.ok(pad.bounds.min.y > -.105 && pad.bounds.max.y < .085);
      const ray = new THREE.Raycaster(new THREE.Vector3(x, -.018, 0), new THREE.Vector3(0, 0, -1));
      const hit = ray.intersectObject(group, true)[0];
      assert.equal(hit.object.name, pad.mesh.name); assert.equal(hit.instanceId, pad.instanceIndex);
      close(hit.point.z, -.774);
    }
    close(parts.get('edge-front').bounds.max.y, .136);
    close(parts.get('bollard-head-0').bounds.max.y, .215);
    assert.ok(parts.get('bollard-head-0').bounds.max.x < -10.9);
    assert.ok(parts.get('bollard-head-1').bounds.min.x > -10.3);
    assert.ok(!group.userData.parts.some(part => /ship|vessel|traffic|cargo|route/.test(part.id)));
    group.dispose();
  });
}

test('determinism, independent metadata and stable coarse/detail structural envelope', () => {
  const snapshot = group => {
    const { meshes } = objects(group);
    return meshes.map(mesh => ({
      name: mesh.name, position: mesh.position.toArray(), matrix: mesh.instanceMatrix?.array.slice(),
      vertices: mesh.geometry.attributes.position.array.slice(), indices: mesh.geometry.index.array.slice(),
      normals: mesh.geometry.attributes.normal.array.slice(), color: mesh.material.color.getHex(),
    }));
  };
  for (const detail of [false, true]) {
    const options = Object.freeze({ detail }), first = secondaryQuay(THREE, options), second = secondaryQuay(THREE, options);
    assert.deepEqual(snapshot(first), snapshot(second)); assert.deepEqual(first.userData, second.userData);
    first.userData.contacts[0].position[0] = 5; first.userData.fixtures[0].position[0] = 8;
    first.userData.bounds.min[0] = 0;
    assert.equal(second.userData.contacts[0].position[0], -10.6);
    assert.equal(second.userData.fixtures[0].position[0], -11.005);
    assert.ok(second.userData.bounds.min[0] < -11);
    first.dispose(); second.dispose();
  }
  const coarse = secondaryQuay(THREE, { detail: false }), detail = secondaryQuay(THREE);
  assert.deepEqual(coarse.userData.bounds, detail.userData.bounds);
  assert.deepEqual(coarse.userData.attachments, detail.userData.attachments);
  assert.deepEqual(coarse.userData.accessProfile, detail.userData.accessProfile);
  assert.ok(coarse.userData.budgets.triangles < detail.userData.budgets.triangles);
  coarse.dispose(); detail.dispose();
});

test('fresh, used resources; complete idempotent disposal survives child detachment and foreign attachment', () => {
  for (const detail of [false, true]) {
    const allocated = new Set(), counts = new Map(), tracked = { ...THREE };
    for (const name of ['BufferGeometry', 'BoxGeometry', 'CylinderGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
      tracked[name] = class extends THREE[name] {
        constructor(...args) {
          super(...args); allocated.add(this);
          this.addEventListener('dispose', () => counts.set(this, (counts.get(this) ?? 0) + 1));
        }
      };
    const first = secondaryQuay(tracked, { detail }), second = secondaryQuay(THREE, { detail });
    const a = objects(first), b = objects(second);
    assert.deepEqual(allocated, new Set([...a.resources, ...a.meshes.filter(mesh => mesh.isInstancedMesh)]));
    assert.equal(counts.size, 0); assert.ok([...a.resources].every(resource => !b.resources.has(resource)));
    let survivorDisposals = 0;
    b.resources.forEach(resource => resource.addEventListener('dispose', () => survivorDisposals++));
    const survivorBefore = structuredClone(second.userData);
    first.remove(first.getObjectByName('utility-skids')); first.remove(first.children[0]);
    first.add(second);
    first.dispose(); first.dispose();
    assert.equal(counts.size, allocated.size); assert.ok([...counts.values()].every(count => count === 1));
    assert.equal(survivorDisposals, 0); assert.deepEqual(second.userData, survivorBefore);
    assert.equal(first.userData.disposed, true); assert.equal(second.userData.disposed, false);
    second.dispose(); second.dispose(); assert.equal(survivorDisposals, b.resources.size);
  }
});

test('invalid options and incomplete injection fail before any construction', () => {
  let allocations = 0;
  const tracked = { ...THREE };
  for (const name of ['Group', 'Object3D', 'BufferGeometry', 'BoxGeometry', 'CylinderGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
    tracked[name] = class extends THREE[name] { constructor(...args) { super(...args); allocations++; } };
  for (const options of [null, true, false, 0, '', 'true', [], () => {}])
    assert.throws(() => secondaryQuay(tracked, options), /options/);
  for (const detail of [null, 0, 1, '', 'true', [], {}, NaN])
    assert.throws(() => secondaryQuay(tracked, { detail }), /detail/);
  for (const namespace of [null, undefined, {}, { Group: THREE.Group }])
    assert.throws(() => secondaryQuay(namespace), /THREE/);
  for (const name of ['Group', 'Object3D', 'BufferGeometry', 'Float32BufferAttribute', 'Mesh',
    'InstancedMesh', 'MeshStandardMaterial', 'BoxGeometry', 'CylinderGeometry', 'Matrix4', 'Vector3', 'Box3'])
    assert.throws(() => secondaryQuay({ ...tracked, [name]: null }), /THREE/);
  assert.equal(allocations, 0);
});
