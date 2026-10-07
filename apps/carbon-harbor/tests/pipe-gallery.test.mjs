import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pipeGallery } from '../src/pipe-gallery.mjs';
import { storageTanks } from '../src/storage-tanks.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const fixture = { position: [6.7, .125, -4.66], length: 3 };
const EPSILON = 2e-6;
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const triangleCount = geometry => (geometry.index?.count ?? geometry.attributes.position.count) / 3;
const fixtureMatrix = fixture => new THREE.Matrix4().makeRotationY(fixture.rotation ?? 0).setPosition(...fixture.position);

function inspect(group) {
  const solids = new Map(), actual = new THREE.Box3(), localBounds = group.userData.fixtures.map(() => new THREE.Box3());
  const totals = group.userData.fixtures.map(() => 0);
  group.updateMatrixWorld(true);
  for (const mesh of group.children) {
    assert.ok(mesh.isInstancedMesh);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    assert.ok(mesh.count > 0);
    assert.equal(mesh.count, mesh.userData.parts.length);
    assert.ok(mesh.boundingSphere.radius > 0 && Number.isFinite(mesh.boundingSphere.radius));
    assert.equal(mesh.geometry.groups.length, 0);
    const { position, normal } = mesh.geometry.attributes;
    for (const attribute of Object.values(mesh.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
    assert.equal(normal.count, position.count);
    for (let i = 0; i < normal.count; i++)
      assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-6);
    const indices = mesh.geometry.index?.array ?? Array.from({ length: position.count }, (_, i) => i);
    assert.equal(indices.length % 3, 0);
    assert.ok(indices.every(index => Number.isInteger(index) && index >= 0 && index < position.count));
    for (let instance = 0; instance < mesh.count; instance++) {
      const part = mesh.userData.parts[instance], placement = group.userData.fixtures[part.fixtureIndex];
      assert.equal(mesh.name, part.meshName); assert.equal(instance, part.instanceIndex);
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(instance, matrix); matrix.premultiply(mesh.matrixWorld);
      assert.ok(Number.isFinite(matrix.determinant()) && matrix.determinant() > 0);
      const inverse = fixtureMatrix(placement).invert(), normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
      const vertices = Array.from({ length: position.count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
      const bounds = new THREE.Box3(), triangles = [];
      vertices.forEach(vertex => {
        bounds.expandByPoint(vertex); actual.expandByPoint(vertex);
        localBounds[part.fixtureIndex].expandByPoint(vertex.clone().applyMatrix4(inverse));
      });
      for (let i = 0; i < indices.length; i += 3) {
        const triangle = new THREE.Triangle(...Array.from(indices.slice(i, i + 3), index => vertices[index]));
        assert.ok(triangle.getArea() > 1e-12, `${part.id}: nondegenerate actual triangle`);
        const expected = new THREE.Vector3().fromBufferAttribute(normal, indices[i]).applyNormalMatrix(normalMatrix);
        assert.ok(triangle.getNormal(new THREE.Vector3()).dot(expected) > .84, `${part.id}: outward winding`);
        triangles.push(triangle);
      }
      totals[part.fixtureIndex] += triangleCount(mesh.geometry);
      solids.set(part.id, { triangles, bounds, vertices });
    }
  }
  for (const end of ['min', 'max'])
    assert.ok(actual[end].distanceTo(new THREE.Vector3(...group.userData.bounds[end])) < 1e-10);
  for (const [index, bounds] of localBounds.entries()) for (const end of ['min', 'max'])
    assert.ok(bounds[end].distanceTo(new THREE.Vector3(...group.userData.fixtureBounds[index].local[end])) < 1e-10);
  return { solids, actual, localBounds, totals };
}

function onSurface(solid, point, tolerance = EPSILON) {
  const target = new THREE.Vector3(...point), closest = new THREE.Vector3();
  return solid.triangles.some(triangle => triangle.closestPointToPoint(target, closest).distanceTo(target) < tolerance);
}

test('both tiers have real rounded hollow pipe, exact old envelope and bounded batched triangle/draw costs', () => {
  for (const detail of [false, true]) {
    const group = pipeGallery(THREE, [fixture], { detail });
    const { localBounds, totals, solids } = inspect(group);
    assert.equal(group.userData.assetFamily, 'pipe-gallery-v1');
    assert.equal(group.children.length, detail ? 6 : 5);
    assert.ok(group.children.length <= 8);
    assert.deepEqual(totals, [detail ? 2484 : 996]);
    assert.ok(totals.every(total => total <= 2500));
    assert.ok(localBounds[0].min.distanceTo(new THREE.Vector3(-1.5, 0, -.05)) < EPSILON);
    assert.ok(localBounds[0].max.distanceTo(new THREE.Vector3(1.5, .1, .05)) < EPSILON);
    assert.equal(group.userData.parts.filter(part => part.role.startsWith('saddle-')).length, 3);
    const inverse = fixtureMatrix(fixture).invert();
    for (const role of ['pipe-left', 'pipe-middle', 'pipe-right']) {
      const solid = solids.get(`0:${role}`), radii = new Set();
      for (const vertex of solid.vertices) {
        const local = vertex.clone().applyMatrix4(inverse), radius = Math.hypot(local.y - .0675, local.z);
        assert.ok(Math.abs(radius - .026) < EPSILON || Math.abs(radius - .0215) < EPSILON);
        radii.add(radius.toFixed(4));
      }
      assert.deepEqual([...radii].sort(), ['0.0215', '0.0260']);
    }
    // A ray along the actual bore must pass through all sections and flange pairs.
    const ray = new THREE.Ray(new THREE.Vector3(fixture.position[0] - 2, .1925, fixture.position[2]), new THREE.Vector3(1, 0, 0));
    assert.ok([...solids.values()].every(solid => solid.triangles.every(triangle =>
      !ray.intersectTriangle(triangle.a, triangle.b, triangle.c, false, new THREE.Vector3()))));
    group.dispose();
  }
});

test('real surface contacts connect every fitting to ground; curved saddle interfaces seat in both tiers', () => {
  const placements = [
    fixture, { position: [-2, -.3, 4], length: 1.25, rotation: .73 },
    { position: [.5, .8, -1], length: .2, rotation: -Math.PI / 2 },
  ];
  for (const detail of [false, true]) {
    const group = pipeGallery(THREE, placements, { detail }), { solids } = inspect(group);
    const adjacency = new Map([...solids.keys(), 'ground'].map(id => [id, new Set()]));
    for (const { a, b, points, fixtureIndex, localPoints } of group.userData.contacts) {
      assert.ok(points.length > 0); assert.equal(points.length, localPoints.length);
      for (const [index, point] of points.entries()) {
        assert.ok(onSurface(solids.get(a), point), `${a}: absent contact ${point}`);
        if (b === 'ground') {
          assert.ok(Math.abs(point[1] - placements[fixtureIndex].position[1]) < EPSILON);
          assert.equal(localPoints[index][1], 0);
        } else assert.ok(onSurface(solids.get(b), point), `${b}: absent contact with ${a} at ${point}`);
      }
      adjacency.get(a).add(b); adjacency.get(b).add(a);
    }
    const visited = new Set(['ground']), queue = ['ground'];
    while (queue.length) for (const next of adjacency.get(queue.shift()))
      if (!visited.has(next)) { visited.add(next); queue.push(next); }
    assert.equal(visited.size, solids.size + 1, 'no floating decorative fittings or disconnected supports');
    for (let index = 0; index < placements.length; index++) {
      const seats = group.userData.contacts.filter(contact => contact.fixtureIndex === index && contact.kind === 'pipe-seat');
      assert.equal(seats.length, 3); assert.ok(seats.every(contact => contact.points.length === 10));
      for (const seat of seats) {
        // Midpoints also touch the real planar facets, not only analytic circle vertices.
        for (const edge of [0, 1, 2, 3, 5, 6, 7, 8]) {
          const midpoint = new THREE.Vector3(...seat.points[edge]).lerp(new THREE.Vector3(...seat.points[edge + 1]), .5);
          if (!detail) {
            assert.ok(onSurface(solids.get(seat.a), midpoint.toArray()));
            assert.ok(onSurface(solids.get(seat.b), midpoint.toArray()));
          }
        }
      }
    }
    group.dispose();
  }
});

test('arbitrary Y rotations and lengths preserve geometry-derived local/world bounds and named sockets', () => {
  const placements = [0, .73, -1.8, Math.PI / 2].map((rotation, index) => ({
    position: [index * 2, .125 + index * .1, -index], length: [.2, 1, 3, 6.5][index], rotation,
  }));
  for (const detail of [false, true]) {
    const group = pipeGallery(THREE, placements, { detail }), { localBounds, solids } = inspect(group);
    for (const [index, placement] of placements.entries()) {
      const bounds = localBounds[index];
      assert.ok(bounds.min.distanceTo(new THREE.Vector3(-placement.length / 2, 0, -.05)) < EPSILON);
      assert.ok(bounds.max.distanceTo(new THREE.Vector3(placement.length / 2, .1, .05)) < EPSILON);
      const actualWorld = new THREE.Box3();
      for (const [id, solid] of solids) if (id.startsWith(`${index}:`)) actualWorld.union(solid.bounds);
      for (const end of ['min', 'max'])
        assert.ok(actualWorld[end].distanceTo(new THREE.Vector3(...group.userData.fixtureBounds[index].world[end])) < 1e-10);
      const attachment = group.userData.attachments[index];
      for (const [name, local] of Object.entries(attachment.local)) {
        const expected = new THREE.Vector3(...local).applyMatrix4(fixtureMatrix(placement));
        assert.ok(expected.distanceTo(new THREE.Vector3(...attachment[name])) < 1e-12);
      }
      assert.equal(attachment.boreRadius, .0215);
    }
    group.dispose();
  }
});

test('every actual saddle arc facet bears on the pipe, not just the named contact samples', () => {
  for (const detail of [false, true]) {
    const group = pipeGallery(THREE, [{ ...fixture, rotation: .37 }], { detail });
    const { solids } = inspect(group), inverse = fixtureMatrix(group.userData.fixtures[0]).invert();
    const root = fixtureMatrix(group.userData.fixtures[0]);
    for (const [index, pipeRole] of ['pipe-left', 'pipe-middle', 'pipe-right'].entries()) {
      const saddle = solids.get(`0:saddle-${index}`), pipe = solids.get(`0:${pipeRole}`);
      const arc = saddle.vertices.map(point => point.clone().applyMatrix4(inverse))
        .filter(point => Math.abs(Math.hypot(point.y - .0675, point.z) - .026) < EPSILON);
      const unique = new Map(arc.map(point => [point.toArray().map(value => value.toFixed(6)).join(','), point]));
      assert.equal(unique.size, detail ? 18 : 10);
      const xMin = Math.min(...[...unique.values()].map(point => point.x));
      const face = [...unique.values()].filter(point => Math.abs(point.x - xMin) < EPSILON).sort((a, b) => a.z - b.z);
      assert.equal(face.length, detail ? 9 : 5);
      for (let edge = 0; edge < face.length - 1; edge++) {
        const point = face[edge].clone().lerp(face[edge + 1], .5).applyMatrix4(root).toArray();
        assert.ok(onSurface(saddle, point)); assert.ok(onSurface(pipe, point));
      }
    }
    group.dispose();
  }
});

test('accepted dimension boundaries retain finite nondegenerate geometry at Float32 placement extremes', () => {
  for (const detail of [false, true]) {
    const group = pipeGallery(THREE, [
      { position: [0, 0, 0], length: 1000, rotation: .73 },
      { position: [999.8, -999.8, 999.8], length: .2, rotation: -1.17 },
    ], { detail });
    const { totals } = inspect(group);
    assert.deepEqual(totals, [detail ? 2484 : 996, detail ? 2484 : 996]);
    group.dispose();
  }
});

test('coarse preserves structural placements, contacts and envelope while stripping only fasteners and tessellation', () => {
  const coarse = pipeGallery(THREE, [fixture], { detail: false }), detailed = pipeGallery(THREE, [fixture]);
  assert.deepEqual(coarse.userData.attachments, detailed.userData.attachments);
  const structuralParts = group => group.userData.parts.filter(part => !part.role.includes('-bolt-'));
  assert.deepEqual(structuralParts(coarse), structuralParts(detailed));
  assert.deepEqual(coarse.userData.contacts, detailed.userData.contacts.filter(contact => contact.kind !== 'bolt-seat'));
  const a = inspect(coarse), b = inspect(detailed);
  assert.ok(a.actual.min.distanceTo(b.actual.min) < EPSILON && a.actual.max.distanceTo(b.actual.max) < EPSILON);
  assert.ok(a.totals[0] < b.totals[0] * .5);
  coarse.dispose(); detailed.dispose();
});

test('fixture count scales instances, not draw objects or shared geometry allocations', () => {
  const placements = Array.from({ length: 32 }, (_, index) => ({
    ...fixture, position: [index * 4, .125, -4.66], rotation: index * .13,
  }));
  for (const detail of [false, true]) {
    const group = pipeGallery(THREE, placements, { detail });
    assert.equal(group.children.length, detail ? 6 : 5);
    assert.equal(new Set(group.children.map(mesh => mesh.geometry)).size, detail ? 5 : 4);
    const total = group.children.reduce((count, mesh) => count + triangleCount(mesh.geometry) * mesh.count, 0);
    assert.equal(total, placements.length * (detail ? 2484 : 996));
    assert.ok(group.children.every(mesh => mesh.count >= placements.length));
    group.dispose();
  }
});

test('deterministic output clones caller data and independently owns and disposes all allocated resources exactly once', () => {
  for (const detail of [false, true]) for (let cycle = 0; cycle < 3; cycle++) {
    const allocated = new Set(), wrapped = { ...THREE };
    for (const name of ['BufferGeometry', 'BoxGeometry', 'ExtrudeGeometry', 'CylinderGeometry', 'MeshStandardMaterial'])
      wrapped[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const input = structuredClone([fixture]);
    const a = pipeGallery(wrapped, input, { detail }), b = pipeGallery(THREE, [fixture], { detail });
    assert.deepEqual(resources(a), allocated);
    assert.equal(allocated.size, detail ? 10 : 8);
    assert.ok([...allocated].every(resource => !resources(b).has(resource)));
    assert.deepEqual(a.userData, b.userData);
    const snapshot = group => group.children.map(mesh => ({
      name: mesh.name, matrix: [...mesh.instanceMatrix.array], positions: [...mesh.geometry.attributes.position.array],
      normals: [...mesh.geometry.attributes.normal.array], index: mesh.geometry.index ? [...mesh.geometry.index.array] : null,
      color: mesh.material.color.getHex(),
    }));
    assert.deepEqual(snapshot(a), snapshot(b));
    input[0].position[0] = 900; input[0].length = 25;
    assert.deepEqual(a.userData.fixtures[0], { ...fixture, rotation: 0 });
    assert.deepEqual(snapshot(a), snapshot(b));
    const events = new Map([...allocated, ...a.children, ...resources(b), ...b.children].map(resource => [resource, 0]));
    for (const resource of events.keys()) resource.addEventListener('dispose', () => events.set(resource, events.get(resource) + 1));
    a.dispose(); a.dispose();
    for (const resource of [...allocated, ...a.children]) assert.equal(events.get(resource), 1);
    for (const resource of [...resources(b), ...b.children]) assert.equal(events.get(resource), 0);
    inspect(b);
    b.dispose(); b.dispose();
    assert.ok([...events.values()].every(count => count === 1));
  }
});

test('all invalid fixtures and options fail before allocating or reading THREE, including late invalid input', () => {
  const invalid = [
    undefined, null, [], {}, [null], [{}], new Array(1),
    ...[0, -.2, .1999, NaN, Infinity, '3', Number.MIN_VALUE, Number.MAX_VALUE, 1001]
      .map(length => [{ ...fixture, length }]),
    ...[undefined, null, [], [0, 0], [0, 0, 0, 0], new Array(3), [0, NaN, 0], [Infinity, 0, 0], ['0', 0, 0], [1e15, 0, 0]]
      .map(position => [{ ...fixture, position }]),
    ...[null, NaN, Infinity, '0'].map(rotation => [{ ...fixture, rotation }]),
    [fixture, { ...fixture, length: 0 }],
  ];
  let reads = 0;
  const noAllocations = new Proxy({}, { get() { reads++; throw new Error('THREE accessed before validation'); } });
  for (const input of invalid) assert.throws(() => pipeGallery(noAllocations, input), /[Pp]ipe gallery/);
  for (const detail of [null, 'false', 0, 1])
    assert.throws(() => pipeGallery(noAllocations, [fixture], { detail }), /boolean/);
  assert.equal(reads, 0);
});

const tankFixtures = [-.72, .72].flatMap(x => [-.57, .57].map(z => ({
  position: [6.7 + x, .125, -5.9 + z - .18], radius: .43, height: x < 0 ? .64 : .79,
})));
const connectedFixture = {
  ...fixture,
  tankConnections: { tanks: tankFixtures, footprint: { min: [-2.1, -2.89], max: [2.1, .41] } },
};
function geometrySolid(geometry, matrix) {
  const vertices = Array.from({ length: geometry.attributes.position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(matrix));
  const indices = geometry.index?.array ?? vertices.map((_, i) => i), triangles = [];
  for (let i = 0; i < indices.length; i += 3)
    triangles.push(new THREE.Triangle(...Array.from(indices.slice(i, i + 3), index => vertices[index])));
  return { vertices, triangles };
}
function tankShells(group) {
  const shells = new Map();
  for (const part of group.userData.parts.filter(part => part.role === 'shell')) {
    const mesh = group.getObjectByName(part.meshName), matrix = new THREE.Matrix4();
    mesh.getMatrixAt(part.instanceIndex, matrix);
    shells.set(part.fixtureIndex, geometrySolid(mesh.geometry, matrix));
  }
  return shells;
}
function transformedFixture(yaw, independentTankYaw = false) {
  const result = structuredClone(connectedFixture), origin = new THREE.Vector3(...fixture.position);
  result.rotation = yaw;
  result.tankConnections.tanks.forEach((tank, index) => {
    tank.position = new THREE.Vector3(...tank.position).sub(origin)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(origin).toArray();
    tank.rotation = yaw + (independentTankYaw ? index * .21 : 0);
  });
  return result;
}

test('four-tank manifold stays on the existing foundation with zero extra draws and under 2500 extra detailed triangles', () => {
  for (const detail of [false, true]) {
    const group = pipeGallery(THREE, [connectedFixture], { detail });
    const { localBounds, totals } = inspect(group);
    assert.equal(group.children.length, detail ? 6 : 5);
    assert.equal(new Set(group.children.map(mesh => mesh.geometry)).size, detail ? 5 : 4);
    assert.equal(totals[0], detail ? 4956 : 2316);
    assert.equal(totals[0] - (detail ? 2484 : 996), detail ? 2472 : 1320);
    assert.ok(totals[0] - (detail ? 2484 : 996) <= 2500);
    assert.equal(group.userData.tankContacts.length, 4);
    assert.equal(group.userData.parts.filter(part => part.role.endsWith('-branch')).length, 4);
    assert.equal(group.userData.parts.filter(part => part.role.endsWith('-saddle') && part.role.includes('support')).length, 6);
    assert.ok(localBounds[0].min.x >= -2.1 && localBounds[0].max.x <= 2.1);
    assert.ok(localBounds[0].min.z >= -2.89 && localBounds[0].max.z <= .41);
    assert.ok(Math.abs(localBounds[0].min.y) < EPSILON);
    assert.ok(localBounds[0].max.y < .13);
    group.dispose();
  }
});

test('all manifold contacts lie on actual surfaces and every branch has a supported path to the original header', () => {
  for (const detail of [false, true]) for (const yaw of [0, .43]) {
    const input = transformedFixture(yaw);
    const group = pipeGallery(THREE, [input], { detail }), { solids } = inspect(group);
    const adjacency = new Map([...solids.keys(), 'ground'].map(id => [id, new Set()]));
    const foundationGeometry = new THREE.BoxGeometry(4.2, .045, 3.3);
    const foundationMatrix = fixtureMatrix(input).multiply(new THREE.Matrix4().makeTranslation(0, -.0225, -1.24));
    const foundation = geometrySolid(foundationGeometry, foundationMatrix);
    let manifoldFootContacts = 0;
    for (const { a, b, points, kind } of group.userData.contacts) {
      for (const point of points) {
        assert.ok(onSurface(solids.get(a), point), `${a}: missing actual contact`);
        if (b === 'ground') {
          assert.ok(onSurface(foundation, point), `${a}: must bear on the real foundation top`);
          if (kind === 'manifold-foundation') manifoldFootContacts++;
        } else assert.ok(onSurface(solids.get(b), point), `${a}/${b}: disconnected`);
      }
      // Do not connect independent grounded objects via an abstract "ground" node.
      if (b !== 'ground') { adjacency.get(a).add(b); adjacency.get(b).add(a); }
    }
    assert.equal(manifoldFootContacts, 24);
    const visited = new Set(['0:pipe-middle']), queue = ['0:pipe-middle'];
    while (queue.length) for (const next of adjacency.get(queue.shift()))
      if (!visited.has(next)) { visited.add(next); queue.push(next); }
    assert.equal(visited.size, solids.size, 'one physically connected supported manifold, not standalone branches');
    foundationGeometry.dispose(); group.dispose();
  }
});

test('branch ends meet real storageTanks shells, including coarse facets and independent tank rotations', () => {
  for (const detail of [false, true]) for (const yaw of [0, .43]) {
    const input = transformedFixture(yaw, true);
    const group = pipeGallery(THREE, [input], { detail }), { solids } = inspect(group);
    const tanks = storageTanks(THREE, input.tankConnections.tanks, { detail }), shells = tankShells(tanks);
    const inverse = fixtureMatrix(input).invert();
    for (const contact of group.userData.tankContacts) {
      const branch = solids.get(contact.pipePart), shell = shells.get(contact.tankIndex);
      for (const point of contact.points) {
        assert.ok(onSurface(branch, point), 'declared wall contact is on the actual branch skin');
        assert.ok(onSurface(shell, point), 'declared wall contact is on the actual storageTanks shell');
      }
      const endVertices = branch.vertices.filter(vertex =>
        Math.abs(vertex.clone().applyMatrix4(inverse).x - contact.localEndpoint[0]) < EPSILON);
      assert.ok(endVertices.length >= 24);
      for (const vertex of endVertices) {
        // storageTanks' shell is convex. Every end-ring vertex must enter its actual
        // triangulated solid, not merely touch the tank's circular analytic envelope.
        assert.ok(shell.triangles.every(triangle =>
          triangle.getNormal(new THREE.Vector3()).dot(vertex.clone().sub(triangle.a)) < EPSILON),
        `tank ${contact.tankIndex}: an end-ring vertex misses the real shell`);
      }
      const socket = group.userData.attachments[0][`tank${contact.tankIndex}`];
      assert.ok(onSurface(shell, socket));
    }
    group.dispose(); tanks.dispose();
  }
});

test('connections reuse all scoped allocations, clone nested inputs and leave independently owned tanks intact', () => {
  for (const detail of [false, true]) {
    const allocated = new Set(), wrapped = { ...THREE };
    for (const name of ['BufferGeometry', 'BoxGeometry', 'ExtrudeGeometry', 'CylinderGeometry', 'MeshStandardMaterial'])
      wrapped[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const input = structuredClone(connectedFixture);
    const a = pipeGallery(wrapped, [input], { detail }), b = pipeGallery(THREE, [connectedFixture], { detail });
    const tanks = storageTanks(THREE, tankFixtures, { detail });
    assert.deepEqual(resources(a), allocated);
    assert.equal(allocated.size, detail ? 10 : 8);
    assert.ok([...allocated].every(resource => !resources(b).has(resource) && !resources(tanks).has(resource)));
    assert.deepEqual(a.userData, b.userData);
    assert.deepEqual(a.children.map(mesh => [...mesh.instanceMatrix.array]), b.children.map(mesh => [...mesh.instanceMatrix.array]));
    input.tankConnections.tanks[0].position[0] = 500;
    input.tankConnections.tanks[0].radius = 5;
    input.tankConnections.footprint.min[0] = -999;
    assert.deepEqual(a.userData, b.userData);
    const events = new Map([...allocated, ...a.children, ...resources(b), ...b.children, ...resources(tanks), ...tanks.children]
      .map(resource => [resource, 0]));
    for (const resource of events.keys()) resource.addEventListener('dispose', () => events.set(resource, events.get(resource) + 1));
    a.dispose(); a.dispose();
    for (const resource of [...allocated, ...a.children]) assert.equal(events.get(resource), 1);
    for (const resource of [...resources(b), ...b.children, ...resources(tanks), ...tanks.children]) assert.equal(events.get(resource), 0);
    inspect(b);
    b.dispose(); tanks.dispose();
    assert.ok([...events.values()].every(count => count === 1));
  }
});

test('invalid optional connections fail before any THREE access; absent and undefined preserve legacy output', () => {
  const invalid = [null, false, {}, { tanks: [] }, { ...connectedFixture.tankConnections, tanks: tankFixtures.slice(0, 3) }];
  const mutate = change => {
    const copy = structuredClone(connectedFixture.tankConnections); change(copy); invalid.push(copy);
  };
  for (const value of [null, {}, { min: [0, 0], max: [0, 0] }, { min: [-2, NaN], max: [2, 1] },
    { min: [-1.3, -2.89], max: [1.3, .41] }, { min: [-2], max: [2, 1] }])
    mutate(copy => { copy.footprint = value; });
  for (const value of [null, {}, { ...tankFixtures[0], radius: 0 }, { ...tankFixtures[0], height: .1 },
    { ...tankFixtures[0], rotation: NaN }, { ...tankFixtures[0], position: [0, NaN, 0] },
    { ...tankFixtures[0], position: [6.7, .125, -6.65] }, { ...tankFixtures[0], position: [5.98, .126, -6.65] },
    { ...tankFixtures[0], position: [5.98, .125, -4] }, { ...tankFixtures[0], position: [5.98, .125, -6.3] }])
    mutate(copy => { copy.tanks[0] = value; });
  mutate(copy => { copy.tanks[0] = structuredClone(copy.tanks[1]); });
  let reads = 0;
  const noAllocations = new Proxy({}, { get() { reads++; throw new Error('THREE accessed before validation'); } });
  for (const tankConnections of invalid) assert.throws(() =>
    pipeGallery(noAllocations, [fixture, { ...fixture, tankConnections }]), /tankConnections/);
  assert.equal(reads, 0);
  for (const detail of [false, true]) {
    const a = pipeGallery(THREE, [fixture], { detail });
    const b = pipeGallery(THREE, [{ ...fixture, tankConnections: undefined }], { detail });
    assert.deepEqual(a.userData, b.userData);
    assert.deepEqual(a.children.map(mesh => [...mesh.instanceMatrix.array]), b.children.map(mesh => [...mesh.instanceMatrix.array]));
    a.dispose(); b.dispose();
  }
});
