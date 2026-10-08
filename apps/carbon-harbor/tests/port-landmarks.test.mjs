import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { portLandmarks } from '../src/port-landmarks.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const PORTS = ['port-sines', 'port-barcelona', 'port-tangier', 'port-odesa'], EPS = 2e-6;
const meshes = group => { const result = []; group.traverse(object => { if (object.isMesh) result.push(object); }); return result; };
const resources = group => new Set(meshes(group).flatMap(mesh => [mesh.geometry, mesh.material]));
const dispose = group => { meshes(group).forEach(mesh => mesh.dispose?.()); resources(group).forEach(resource => resource.dispose()); };
const triangles = group => meshes(group).reduce((sum, mesh) =>
  sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * (mesh.isInstancedMesh ? mesh.count : 1), 0);
const envelope = port => ({
  'port-sines': { min: [.25, .125, -2], max: [1.75, .95, -1.1] },
  'port-barcelona': { min: [.35, .125, -2], max: [1.65, .55, -1.3] },
  'port-tangier': { min: [1.27, .12, -1.13], max: [1.63, 1.49, -.77] },
  'port-odesa': { min: [1.20, .12, .12], max: [1.56, 1.49, .48] },
})[port];
const near = (a, b, label) => assert.ok(Math.abs(a - b) < EPS, `${label}: ${a} != ${b}`);

function inspect(group) {
  const actual = new THREE.Box3(), solids = new Map();
  group.updateMatrixWorld(true);
  const solid = (id, vertices, indices, normal, matrix, start = 0, count = indices.length) => {
    const faces = [], bounds = new THREE.Box3(), normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const edges = new Map();
    const vertexKey = vertex => vertex.toArray().map(value => value.toFixed(9)).join(',');
    for (let offset = start; offset < start + count; offset += 3) {
      const face = new THREE.Triangle(...Array.from(indices.slice(offset, offset + 3), i => vertices[i]));
      assert.ok(face.getArea() > 1e-13, `${id}: degenerate triangle`);
      const expected = new THREE.Vector3().fromBufferAttribute(normal, indices[offset]).applyMatrix3(normalMatrix).normalize();
      assert.ok(face.getNormal(new THREE.Vector3()).dot(expected) > .99999, `${id}: normal/winding disagreement`);
      faces.push(face);
      for (const vertex of [face.a, face.b, face.c]) { bounds.expandByPoint(vertex); actual.expandByPoint(vertex); }
      const keys = [face.a, face.b, face.c].map(vertexKey);
      for (let edge = 0; edge < 3; edge++) {
        const a = keys[edge], b = keys[(edge + 1) % 3], key = [a, b].sort().join('|');
        const entry = edges.get(key) ?? { count: 0, orientation: 0 };
        entry.count++; entry.orientation += a < b ? 1 : -1; edges.set(key, entry);
      }
    }
    assert.ok([...edges.values()].every(edge => edge.count === 2 && edge.orientation === 0), `${id}: watertight oriented edges`);
    const center = bounds.getCenter(new THREE.Vector3());
    assert.ok(faces.every(face => face.getNormal(new THREE.Vector3()).dot(face.a.clone().sub(center)) > 1e-8),
      `${id}: convex closed outward solid`);
    const volume = faces.reduce((sum, face) => sum + face.a.clone().sub(center).dot(
      face.b.clone().sub(center).cross(face.c.clone().sub(center))) / 6, 0);
    assert.ok(volume > 1e-12, `${id}: positive solid volume`);
    solids.set(id, { faces, bounds });
  };
  for (const mesh of meshes(group)) {
    const { position, normal } = mesh.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite)); assert.ok(normal.array.every(Number.isFinite));
    const indices = mesh.geometry.index?.array ?? Array.from({ length: position.count }, (_, i) => i);
    assert.equal(indices.length % 3, 0);
    assert.ok(indices.every(i => Number.isInteger(i) && i >= 0 && i < position.count));
    for (let i = 0; i < normal.count; i++) near(new THREE.Vector3().fromBufferAttribute(normal, i).length(), 1, 'unit normal');
    for (let instance = 0; instance < (mesh.isInstancedMesh ? mesh.count : 1); instance++) {
      const matrix = new THREE.Matrix4();
      if (mesh.isInstancedMesh) mesh.getMatrixAt(instance, matrix);
      matrix.premultiply(mesh.matrixWorld);
      assert.ok(matrix.elements.every(Number.isFinite)); assert.ok(matrix.determinant() > 0);
      const vertices = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
      if (mesh.isInstancedMesh) {
        const part = mesh.userData.parts[instance];
        solid(`fixture-${part.fixtureIndex}-${part.role}-${instance}`, vertices, indices, normal, matrix);
      } else for (const part of mesh.userData.parts)
        solid(part.id, vertices, indices, normal, matrix, part.vertexStart, part.vertexCount);
    }
  }
  const expected = envelope(group.userData.portId), computed = new THREE.Box3().setFromObject(group);
  for (const end of ['min', 'max']) for (let axis = 0; axis < 3; axis++) {
    const value = actual[end].getComponent(axis);
    near(value, expected[end][axis], `${group.userData.portId} ${end}[${axis}]`);
    near(value, group.userData.bounds[end][axis], 'geometry-derived metadata');
    near(value, computed[end].getComponent(axis), 'THREE camera bounds');
  }
  return { actual, solids };
}

const onSurface = (solid, point) => {
  const target = new THREE.Vector3(...point);
  return solid.faces.some(face => face.closestPointToPoint(target, new THREE.Vector3()).distanceTo(target) < EPS);
};
const inSolid = (solid, point) => solid.faces.every(face =>
  face.getNormal(new THREE.Vector3()).dot(point.clone().sub(face.a)) <= EPS);
const intersects = (a, b) => a.bounds.clone().expandByScalar(EPS).intersectsBox(b.bounds) &&
  (a.faces.some(face => [face.a, face.b, face.c].some(point => inSolid(b, point))) ||
   b.faces.some(face => [face.a, face.b, face.c].some(point => inSolid(a, point))));

test('both tiers have actual finite closed geometry, explicit local envelopes inside retained camera bounds and bounded costs', () => {
  for (const port of PORTS) for (const detail of [false, true]) {
    const group = portLandmarks(THREE, port, { detail });
    assert.equal(group.userData.assetFamily, 'port-landmarks-v1');
    assert.equal(group.userData.siteProfile.illustrative, true);
    inspect(group);
    assert.ok(meshes(group).length <= 12);
    assert.ok(triangles(group) <= 4000);
    assert.ok(meshes(group).some(mesh => !mesh.isInstancedMesh && mesh.userData.parts.length > 1), 'scoped material batching');
    dispose(group);
  }
});

test('all declared contacts are real solid contacts and every fitting has a connected path to ground', () => {
  for (const port of PORTS) for (const detail of [false, true]) {
    const group = portLandmarks(THREE, port, { detail }), { solids } = inspect(group);
    for (const { a, b, point, kind } of group.userData.contacts) {
      assert.ok(solids.has(a) && solids.has(b));
      const target = new THREE.Vector3(...point);
      assert.ok(inSolid(solids.get(a), target), `${port}: ${a} misses ${point}`);
      assert.ok(inSolid(solids.get(b), target), `${port}: ${b} misses ${point}`);
      if (kind === 'bearing') {
        assert.ok(onSurface(solids.get(a), point), `${a}: bearing not on surface`);
        assert.ok(onSurface(solids.get(b), point), `${b}: bearing not on surface`);
      }
    }
    for (const { support, point, fixtureIndex } of group.userData.fixtureContacts) {
      assert.ok(onSurface(solids.get(support), point), 'door attached to a real flat wall');
      const threshold = [...solids].find(([id]) => id.startsWith(`fixture-${fixtureIndex}-threshold-`))[1];
      assert.ok(onSurface(threshold, point), 'actual threshold touches wall');
      const fixture = group.userData.fixtures[fixtureIndex];
      for (const side of [-1, 1]) for (const height of [0, fixture.height])
        assert.ok(onSurface(solids.get(support), [point[0] + side * fixture.width / 2, point[1] + height, point[2]]));
    }
    const entries = [...solids], links = new Map(entries.map(([id]) => [id, new Set()]));
    for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++)
      if (intersects(entries[i][1], entries[j][1])) {
        links.get(entries[i][0]).add(entries[j][0]); links.get(entries[j][0]).add(entries[i][0]);
      }
    const grounded = entries.filter(([, value]) => Math.abs(value.bounds.min.y - group.userData.groundY) < EPS).map(([id]) => id);
    assert.ok(grounded.length);
    const visited = new Set([grounded[0]]), queue = [grounded[0]];
    while (queue.length) for (const id of links.get(queue.shift())) if (!visited.has(id)) { visited.add(id); queue.push(id); }
    assert.deepEqual([...solids.keys()].filter(id => !visited.has(id)), [], `${port}: disconnected actual solids`);
    dispose(group);
  }
});

test('coarse and detail retain identical major geometry, structural sockets and envelope', () => {
  for (const port of PORTS) {
    const coarse = portLandmarks(THREE, port, { detail: false }), detailed = portLandmarks(THREE, port);
    const major = group => group.userData.parts.filter(part => part.tier === 'major');
    assert.deepEqual(major(coarse), major(detailed));
    const majorIds = new Set(major(coarse).map(part => part.id));
    assert.deepEqual(coarse.userData.contacts,
      detailed.userData.contacts.filter(contact => majorIds.has(contact.a) && majorIds.has(contact.b)));
    for (const key of ['fixtures', 'fixtureContacts', 'siteProfile']) assert.deepEqual(coarse.userData[key], detailed.userData[key]);
    const a = inspect(coarse), b = inspect(detailed);
    for (const id of majorIds)
      assert.deepEqual(a.solids.get(id).faces.map(face => [face.a.toArray(), face.b.toArray(), face.c.toArray()]),
        b.solids.get(id).faces.map(face => [face.a.toArray(), face.b.toArray(), face.c.toArray()]));
    assert.ok(a.actual.equals(b.actual));
    assert.ok(triangles(detailed) > triangles(coarse));
    dispose(coarse); dispose(detailed);
  }
});

test('port silhouettes are structurally distinct, with restrained heights and qualified regional identity', () => {
  const groups = PORTS.map(port => portLandmarks(THREE, port));
  const [sines, barcelona, tangier, odesa] = groups;
  assert.notDeepEqual(sines.userData.parts, barcelona.userData.parts);
  assert.notDeepEqual(tangier.userData.parts, odesa.userData.parts);
  assert.ok(sines.userData.parts.some(part => part.role === 'low-crenellation'));
  assert.equal(barcelona.userData.parts.filter(part => part.role === 'bastion-merlon').length, 12);
  const s = inspect(sines).solids, b = inspect(barcelona).solids;
  assert.ok(![...s.values()].some(solid => inSolid(solid, new THREE.Vector3(1, .75, -1.65))), 'Sines has an open low courtyard above the rock terrace');
  assert.ok(inSolid(b.get('terreplein'), new THREE.Vector3(1, .35, -1.65)), 'Barcelona has a raised fortified terrace');
  assert.equal(tangier.userData.parts.find(part => part.id === 'shaft').lower.length, 4);
  const shaft = odesa.userData.parts.find(part => part.id === 'shaft');
  assert.equal(shaft.lower.length, 16);
  assert.ok(Math.abs(shaft.lower[0][0] - 1.38) > Math.abs(shaft.upper[0][0] - 1.38), 'Odesa shaft tapers');
  for (const group of [tangier, odesa]) {
    const solids = inspect(group).solids;
    for (const id of ['foundation', 'shaft', 'gallery', 'lantern', 'lantern-roof']) assert.ok(solids.has(id));
    assert.ok(solids.get('gallery').bounds.getSize(new THREE.Vector3()).x > solids.get('shaft').bounds.getSize(new THREE.Vector3()).x);
    assert.ok(solids.get('lantern-roof').bounds.getSize(new THREE.Vector3()).y < .08, 'shallow roof, no spire');
  }
  assert.match(tangier.userData.siteProfile.description, /Cape Spartel.*regional context/);
  assert.doesNotMatch(odesa.userData.siteProfile.description, /Spartel/);
  assert.match(odesa.userData.siteProfile.description, /Odesa.*illustrative/);
  groups.forEach(dispose);
});

test('Barcelona has supported low merlons and actual open embrasures, retaining its angled bastion shoulders', () => {
  for (const detail of [false, true]) {
    const group = portLandmarks(THREE, 'port-barcelona', { detail }), { solids } = inspect(group);
    const battlements = group.userData.parts.filter(part => part.role === 'bastion-merlon');
    assert.equal(battlements.length, 12);
    assert.equal(group.userData.parts.filter(part => part.role === 'bastion-shoulder-coping').length, 4);
    for (const part of battlements) {
      const base = solids.get(part.id.slice(0, part.id.lastIndexOf('-merlon-')));
      const merlon = solids.get(part.id);
      near(merlon.bounds.min.y, .48, 'merlon bottom');
      near(merlon.bounds.max.y, .55, 'unchanged height ceiling');
      for (const [x, z] of part.lower) {
        assert.ok(onSurface(base, [x, .48, z]), 'entire merlon footprint supported on parapet');
        assert.ok(onSurface(merlon, [x, .48, z]), 'true merlon bearing face');
      }
    }
    for (const edge of [1, 3, 5, 7]) {
      const row = battlements.filter(part => part.id.startsWith(`parapet-${edge}-`));
      for (let i = 1; i < row.length; i++) {
        const a = solids.get(row[i - 1].id).bounds.getCenter(new THREE.Vector3());
        const b = solids.get(row[i].id).bounds.getCenter(new THREE.Vector3());
        const gap = a.add(b).multiplyScalar(.5); gap.y = .515;
        assert.ok(![...solids.values()].some(solid => inSolid(solid, gap)), 'crenel is real negative space, not a color stripe');
        assert.ok(onSurface(solids.get(`parapet-${edge}`), [gap.x, .48, gap.z]), 'crenel has a supported sill');
      }
    }
    dispose(group);
  }
});

const fingerprint = group => JSON.stringify({
  metadata: group.userData,
  meshes: meshes(group).map(mesh => ({
    position: [...mesh.geometry.attributes.position.array],
    normal: [...mesh.geometry.attributes.normal.array],
    index: mesh.geometry.index ? [...mesh.geometry.index.array] : null,
    instances: mesh.instanceMatrix ? [...mesh.instanceMatrix.array] : null,
    material: [mesh.material.name, mesh.material.color.getHex(), mesh.material.roughness, mesh.material.metalness],
  })),
});

test('reviewed Barcelona bytes stay fixed while repaired Sines/Odesa have explicit geometry and metadata fingerprints', () => {
  const hashes = {
    'port-sines': ['59e40ae9183a7664359cf976eb487050e69f00b3ecb5459eb45f595376f9941c', 'fa54c24d863d90c8901895b9cb3795ba8da5fbb74e0b9e8a7f1a3bda06456f48'],
    'port-barcelona': ['42c45163700726c86b804d7621dd0bc64983b0980ded3dda5fc809c3f438d79f', '36748a0283aeb92c0d2b28c7e35a52fa914dd3a786788524dfac92ec51465490'],
    'port-odesa': ['1e62b7b11dce2d4cff8681402fc38ab462bafb46a1d9e81939c9782af9a7f319', '939efc21df301001c75bce731a55577e5e605639ed8b5d7072f640bdc042c48a'],
  };
  for (const [port, tiers] of Object.entries(hashes)) for (const detail of [false, true]) {
    const group = portLandmarks(THREE, port, { detail });
    assert.equal(createHash('sha256').update(fingerprint(group)).digest('hex'), tiers[Number(detail)]);
    dispose(group);
  }
});

test('Tangier changes only its existing matte shaft color, with frozen geometry and no extra draws or resources', () => {
  const fullHashes = [
    'd52abc6a64ede076550614714a948a3c5253d9c7c179b16fa7ee62e4c8550918',
    '7b209238487b55d5397e7e2bb3ae3097f09742fae77908a38afec89112c1bc23',
  ];
  const geometryHashes = [
    '3ad83ac5dd3ff36522ec8f1034738d3deb1c669cceee80901104b199a27be0a9',
    '67206b49a28c7b9962e68e946e3c86274cdccc48ba1c6db0193f7921517d8a7b',
  ];
  const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  for (const detail of [false, true]) {
    const group = portLandmarks(THREE, 'port-tangier', { detail }), rendered = meshes(group);
    const shaft = rendered.find(mesh => mesh.material.name === 'landmark-wall');
    assert.deepEqual(shaft.userData.parts.map(part => part.id), ['shaft'], 'finish affects only the shaft');
    assert.equal(shaft.material.color.getHex(), 0xe4e4d8);
    assert.equal(shaft.material.roughness, .88);
    assert.equal(shaft.material.metalness, 0);
    assert.equal(shaft.material.emissive.getHex(), 0);
    assert.equal(shaft.material.map, null);
    assert.equal(shaft.material.transparent, false);
    assert.equal(shaft.material.opacity, 1);
    const snapshot = JSON.parse(fingerprint(group));
    // Undo only the authorized albedo edit before comparison with actual pre-repair bytes.
    snapshot.meshes.find(mesh => mesh.material[0] === 'landmark-wall').material[1] = 0xc7b79a;
    assert.equal(hash(snapshot), fullHashes[Number(detail)]);
    snapshot.meshes.forEach(mesh => { delete mesh.material; });
    assert.equal(hash(snapshot), geometryHashes[Number(detail)]);
    assert.equal(rendered.length, detail ? 8 : 7);
    assert.equal(new Set(rendered.map(mesh => mesh.material)).size, detail ? 8 : 7);
    assert.equal(new Set(rendered.map(mesh => mesh.geometry)).size, 5);
    assert.equal(triangles(group), detail ? 524 : 392);
    inspect(group);
    dispose(group);
  }
});

test('construction is deterministic, fixtures are cloned and simultaneous calls own independent resources', () => {
  for (const port of PORTS) for (const detail of [false, true]) {
    const a = portLandmarks(THREE, port, { detail }), b = portLandmarks(THREE, port, { detail });
    assert.equal(fingerprint(a), fingerprint(b));
    const second = resources(b), disposed = new Set();
    for (const resource of resources(a)) assert.ok(!second.has(resource), 'no global cache');
    second.forEach(resource => resource.addEventListener('dispose', () => disposed.add(resource)));
    const facade = a.children.find(child => child.userData.assetFamily === 'facade-fixtures-v1');
    assert.notEqual(facade.userData.fixtures[0], a.userData.fixtures[0]);
    const before = facade.userData.fixtures[0].position[0];
    a.userData.fixtures[0].position[0] += 10;
    assert.equal(facade.userData.fixtures[0].position[0], before);
    dispose(a); assert.equal(disposed.size, 0);
    inspect(b); dispose(b); assert.equal(disposed.size, second.size);
  }
});

test('every allocated geometry and material is reachable; invalid inputs allocate none', () => {
  const allocated = new Set(), monitored = { ...THREE };
  for (const name of ['BufferGeometry', 'BoxGeometry', 'MeshStandardMaterial'])
    monitored[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
  for (const port of PORTS) for (const detail of [false, true]) {
    allocated.clear();
    const group = portLandmarks(monitored, port, { detail });
    assert.deepEqual(allocated, resources(group));
    const events = new Map([...allocated].map(resource => [resource, 0]));
    allocated.forEach(resource => resource.addEventListener('dispose', () => events.set(resource, events.get(resource) + 1)));
    dispose(group); assert.ok([...events.values()].every(count => count === 1));
  }
  for (const port of [undefined, null, '', 'port-ain-sokhna', 'Sines', 5, {}]) {
    allocated.clear(); assert.throws(() => portLandmarks(monitored, port), TypeError); assert.equal(allocated.size, 0);
  }
  for (const options of [null, 1, false, [], { detail: null }, { detail: 0 }, { detail: 'true' }]) {
    allocated.clear(); assert.throws(() => portLandmarks(monitored, 'port-sines', options), TypeError); assert.equal(allocated.size, 0);
  }
  for (const library of [undefined, null, {}, { Group: THREE.Group }])
    assert.throws(() => portLandmarks(library, 'port-sines'), TypeError);
});
