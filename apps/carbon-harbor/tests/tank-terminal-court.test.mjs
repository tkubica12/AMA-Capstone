import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { tankTerminalCourt } from '../src/tank-terminal-court.mjs';
import { storageTanks } from '../src/storage-tanks.mjs';
import { pipeGallery } from '../src/pipe-gallery.mjs';
import { industrialLights } from '../src/industrial-fixtures.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const EPSILON = 2e-6;
const fixture = () => ({
  position: [6.7, .125, -5.9], width: 4.2, depth: 3.3,
  tanks: [-.72, .72].flatMap(x => [-.57, .57].map(z => ({
    position: [6.7 + x, .125, -5.9 + z - .18], radius: .43, height: x < 0 ? .64 : .79,
  }))),
});
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const horizontalGap = (a, b) => Math.hypot(
  Math.max(a.min.x - b.max.x, b.min.x - a.max.x, 0),
  Math.max(a.min.z - b.max.z, b.min.z - a.max.z, 0),
);
const volumeOverlap = (a, b) => ['x', 'y', 'z'].every(axis =>
  Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]) > EPSILON);
const onCourtSurface = (solid, point) => {
  for (let index = 0; index < solid.vertices.length; index += 3) {
    const triangle = new THREE.Triangle(...solid.vertices.slice(index, index + 3));
    if (triangle.closestPointToPoint(point, new THREE.Vector3()).distanceTo(point) < EPSILON) return true;
  }
  return false;
};

function solids(group) {
  group.updateMatrixWorld(true);
  const result = [];
  for (const mesh of group.children) {
    const position = mesh.geometry.attributes.position;
    const entries = mesh.isInstancedMesh
      ? Array.from({ length: mesh.count }, (_, index) => {
        const matrix = new THREE.Matrix4(); mesh.getMatrixAt(index, matrix); matrix.premultiply(mesh.matrixWorld);
        return { matrix, start: 0, count: position.count, role: mesh.userData.parts?.[index]?.role ?? mesh.name };
      })
      : mesh.userData.parts.map(part => ({
        matrix: mesh.matrixWorld, start: part.vertexStart, count: part.vertexCount, role: part.role,
      }));
    for (const entry of entries) {
      const vertices = Array.from({ length: entry.count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(position, entry.start + i).applyMatrix4(entry.matrix));
      result.push({ role: entry.role, vertices, bounds: new THREE.Box3().setFromPoints(vertices) });
    }
  }
  return result;
}

function consumer(detail, input = fixture()) {
  const tanks = storageTanks(THREE, input.tanks, { detail });
  const [x, y, z] = input.position;
  const gallery = pipeGallery(THREE, [{
    position: [x, y, z + 1.24], length: 3,
    tankConnections: {
      tanks: tanks.userData.fixtures,
      footprint: { min: [-input.width / 2, -input.depth / 2 - 1.24],
        max: [input.width / 2, input.depth / 2 - 1.24] },
    },
  }], { detail });
  const court = tankTerminalCourt(THREE, { ...input, tanks: tanks.userData.fixtures }, { detail });
  return { tanks, gallery, court, dispose: () => { court.dispose(); gallery.dispose(); tanks.dispose(); } };
}

test('actual four tanks, connected manifold and foundations remain untouched with >= .06 plan clearance in both tiers', t => {
  for (const detail of [false, true]) {
    const input = fixture(), { tanks, gallery, court, dispose } = consumer(detail, input);
    try {
      assert.equal(gallery.userData.tankContacts.length, 4, 'test the connected consumer, not an obsolete straight pipe');
      assert.deepEqual(tanks.userData.fixtures, input.tanks.map(tank => ({ ...tank, rotation: 0 })));
      const added = solids(court), tankSolids = solids(tanks), pipeSolids = solids(gallery);
      let tankGap = Infinity, pipeGap = Infinity;
      for (const part of added) {
        for (const tank of tankSolids) {
          assert.ok(!volumeOverlap(part.bounds, tank.bounds), `${part.role} overlaps ${tank.role}`);
          tankGap = Math.min(tankGap, horizontalGap(part.bounds, tank.bounds));
        }
        for (const pipe of pipeSolids) {
          assert.ok(!volumeOverlap(part.bounds, pipe.bounds), `${part.role} overlaps ${pipe.role}`);
          pipeGap = Math.min(pipeGap, horizontalGap(part.bounds, pipe.bounds));
        }
      }
      assert.ok(tankGap >= .06 - EPSILON); assert.ok(pipeGap >= .06 - EPSILON);
      const bounds = new THREE.Box3();
      added.forEach(part => bounds.union(part.bounds));
      assert.ok(bounds.min.x >= 4.6 - EPSILON && bounds.max.x <= 8.8 + EPSILON);
      assert.ok(bounds.min.z >= -7.55 - EPSILON && bounds.max.z <= -4.25 + EPSILON);
      assert.ok(Math.abs(bounds.min.y - .125) < EPSILON);
      assert.ok(bounds.max.y <= .245 + EPSILON);
      t.diagnostic(JSON.stringify({ detail, ...court.userData.geometryCounts,
        bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() }, tankGap, pipeGap }));
    } finally { dispose(); }
  }
});

test('actual geometry is finite, nondegenerate, outward-wound and costs four draws with fewer than 2000 triangles', () => {
  for (const detail of [false, true]) {
    const group = tankTerminalCourt(THREE, fixture(), { detail });
    try {
      let triangles = 0;
      assert.equal(group.children.length, 4);
      for (const mesh of group.children) {
        assert.ok(mesh.isMesh && !Array.isArray(mesh.material));
        assert.equal(mesh.geometry.groups.length, 0);
        assert.ok(mesh.geometry.boundingSphere.radius > 0);
        const { position, normal } = mesh.geometry.attributes, index = mesh.geometry.index.array;
        assert.ok([...position.array, ...normal.array].every(Number.isFinite));
        assert.equal(position.count, normal.count);
        assert.ok(index.every(value => Number.isInteger(value) && value >= 0 && value < position.count));
        assert.equal(index.length % 3, 0); triangles += index.length / 3;
        for (const part of mesh.userData.parts) {
          const center = new THREE.Vector3(...part.min).lerp(new THREE.Vector3(...part.max), .5);
          for (let i = part.vertexStart; i < part.vertexStart + part.vertexCount; i += 3) {
            const tri = new THREE.Triangle(...[i, i + 1, i + 2].map(n => new THREE.Vector3().fromBufferAttribute(position, n)));
            assert.ok(tri.getArea() > 1e-9, part.role);
            const n = tri.getNormal(new THREE.Vector3());
            assert.ok(n.dot(tri.getMidpoint(new THREE.Vector3()).sub(center)) > 1e-5, `${part.role}: outward face`);
            assert.ok(n.dot(new THREE.Vector3().fromBufferAttribute(normal, i)) > .999);
          }
        }
      }
      assert.equal(triangles, group.userData.geometryCounts.triangles);
      assert.ok(triangles <= 2000);
    } finally { group.dispose(); }
  }
});

test('each added solid has a real foundation or rail contact; circulation is connected and front access stays open', () => {
  for (const detail of [false, true]) {
    const { court, dispose } = consumer(detail);
    try {
      const actual = new Map(solids(court).map(solid => [solid.role, solid]));
      const foundation = new THREE.Box3(new THREE.Vector3(4.6, .08, -7.55), new THREE.Vector3(8.8, .125, -4.25));
      for (const part of court.userData.parts) {
        const solid = actual.get(part.role), bounds = solid.bounds;
        const below = part.support === 'foundation' ? foundation : actual.get(part.support).bounds;
        assert.ok(Math.abs(bounds.min.y - below.max.y) < EPSILON, `${part.role}: actual bearing elevation`);
        assert.ok(Math.min(bounds.max.x, below.max.x) - Math.max(bounds.min.x, below.min.x) > .0001);
        assert.ok(Math.min(bounds.max.z, below.max.z) - Math.max(bounds.min.z, below.min.z) > .0001);
        const contact = new THREE.Vector3(
          (Math.max(bounds.min.x, below.min.x) + Math.min(bounds.max.x, below.max.x)) / 2,
          below.max.y,
          (Math.max(bounds.min.z, below.min.z) + Math.min(bounds.max.z, below.max.z)) / 2,
        );
        assert.ok(onCourtSurface(solid, contact), `${part.role}: bearing point on actual bottom triangle`);
        if (part.support !== 'foundation')
          assert.ok(onCourtSurface(actual.get(part.support), contact), `${part.role}: actual supporting triangle`);
        if (part.role.includes('-grate-')) {
          const second = actual.get(part.support.replace('outer', 'inner')).bounds;
          assert.ok(Math.abs(bounds.min.y - second.max.y) < EPSILON);
          assert.ok(bounds.intersectsBox(second) || horizontalGap(bounds, second) < EPSILON);
          const contact2 = new THREE.Vector3(
            (Math.max(bounds.min.x, second.min.x) + Math.min(bounds.max.x, second.max.x)) / 2,
            second.max.y,
            (Math.max(bounds.min.z, second.min.z) + Math.min(bounds.max.z, second.max.z)) / 2,
          );
          assert.ok(onCourtSurface(solid, contact2));
          assert.ok(onCourtSurface(actual.get(part.support.replace('outer', 'inner')), contact2));
        }
      }
      const lanes = court.userData.circulation.map(role => actual.get(role).bounds);
      const visited = new Set([0]);
      for (let pass = 0; pass < lanes.length; pass++) for (let i = 0; i < lanes.length; i++)
        if ([...visited].some(j => horizontalGap(lanes[i], lanes[j]) < EPSILON)) visited.add(i);
      assert.equal(visited.size, lanes.length, 'both front entries connect around the rear, never across a pipe');
      const road = new THREE.Box3(new THREE.Vector3(6.48, .125, -4.43), new THREE.Vector3(6.92, .25, -4.25));
      for (const { bounds, role } of actual.values()) assert.ok(!volumeOverlap(bounds, road), role);
      for (const { bounds, role } of actual.values()) if (!role.includes('entry'))
        assert.ok(bounds.max.z <= -4.77 + EPSILON, 'all edging and ordinary paths stop before the front gallery');
      assert.equal(actual.get('west-front-entry').bounds.max.z, actual.get('east-front-entry').bounds.max.z);
      assert.ok(Math.abs(actual.get('west-front-entry').bounds.max.z + 4.25) < EPSILON);
    } finally { dispose(); }
  }
});

test('front entry doglegs also clear the actual two existing apron-light bases', () => {
  for (const detail of [false, true]) {
    const input = fixture(), court = tankTerminalCourt(THREE, input, { detail });
    const lights = industrialLights(THREE, [-1, 1].map(side => ({
      kind: 'apron', position: [6.7 + side * (4.2 / 2 - .18), .125, -5.9 + 3.3 / 2 - .2],
      height: .585, rotation: side < 0 ? Math.PI / 2 : -Math.PI / 2,
    })));
    try {
      const lightSolids = solids(lights);
      for (const part of solids(court)) for (const light of lightSolids)
        assert.ok(!volumeOverlap(part.bounds, light.bounds), `${part.role} overlaps ${light.role}`);
    } finally {
      court.dispose(); resources(lights).forEach(resource => resource.dispose());
      lights.children.forEach(mesh => mesh.dispose());
    }
  }
});

test('rear drainage turns join actual bed faces with a clear passage instead of transverse rail dams', () => {
  for (const [width, depth] of [[4.1, 3.2], [4.2, 3.3], [20, 20]]) for (const detail of [false, true]) {
    const input = fixture(); input.width = width; input.depth = depth;
    const court = tankTerminalCourt(THREE, input, { detail });
    try {
      const actual = new Map(solids(court).map(solid => [solid.role, solid]));
      const hw = width / 2, hd = depth / 2;
      const point = (x, y, z) => new THREE.Vector3(x, y, z).add(court.position);
      for (const [name, side] of [['west', -1], ['east', 1]]) {
        const corner = actual.get(`${name}-corner-channel-bed`);
        const rearJoin = point(side * (hw - .195), .004, -hd + .16);
        const sideJoin = point(side * (hw - .16), .004, -hd + .195);
        for (const join of [rearJoin, sideJoin]) assert.ok(onCourtSurface(corner, join), `${name}: corner contact`);
        assert.ok(onCourtSurface(actual.get('rear-channel-bed'), rearJoin));
        assert.ok(onCourtSurface(actual.get(`${name}-channel-bed`), sideJoin));
        const path = [
          point(side * (hw - .235), .009, -hd + .16),
          point(side * (hw - .16), .009, -hd + .16),
          point(side * (hw - .16), .009, -hd + .24),
        ];
        for (let leg = 1; leg < path.length; leg++) for (let step = 0; step <= 20; step++) {
          const probe = path[leg - 1].clone().lerp(path[leg], step / 20);
          for (const solid of actual.values())
            assert.ok(!solid.bounds.containsPoint(probe), `${name}: channel obstructed by ${solid.role}`);
        }
      }
    } finally { court.dispose(); }
  }
});

test('flared service mouths widen toward the road with actual paved contacts and no overlay solids', () => {
  for (const detail of [false, true]) {
    const input = fixture(), court = tankTerminalCourt(THREE, input, { detail });
    try {
      const actual = new Map(solids(court).map(solid => [solid.role, solid]));
      for (const [name, side] of [['west', -1], ['east', 1]]) {
        const entry = actual.get(`${name}-front-entry`), flare = actual.get(`${name}-front-entry-flare`);
        const z = input.depth / 2, throat = 1.61;
        for (const offset of [.01, .1, .19]) {
          const contact = new THREE.Vector3(side * throat, .006, z - offset).add(court.position);
          assert.ok(onCourtSurface(entry, contact)); assert.ok(onCourtSurface(flare, contact));
        }
        for (const [inward, back] of [[.02, .19], [.06, .1], [.15, .01]]) {
          const top = new THREE.Vector3(side * (throat - inward), .012, z - back).add(court.position);
          assert.ok(onCourtSurface(flare, top), `${name}: usable paved mouth, not a painted mark`);
        }
        const front = flare.vertices.filter(vertex => Math.abs(vertex.z - (court.position.z + z)) < EPSILON);
        const width = Math.max(...front.map(vertex => vertex.x)) - Math.min(...front.map(vertex => vertex.x));
        assert.ok(Math.abs(width - .18) < EPSILON, `${name}: .18 additional road-end width`);
        assert.ok(!volumeOverlap(entry.bounds, flare.bounds));
        assert.ok(court.userData.circulation.includes(flare.role));
      }
      const added = [...actual.values()];
      for (let i = 0; i < added.length; i++) for (let j = i + 1; j < added.length; j++)
        assert.ok(!volumeOverlap(added[i].bounds, added[j].bounds),
          `${added[i].role} intersects ${added[j].role}`);
    } finally { court.dispose(); }
  }
});

test('grounded curb ends taper to entry paving height while leaving the entire gallery frontage open', () => {
  for (const detail of [false, true]) {
    const court = tankTerminalCourt(THREE, fixture(), { detail });
    try {
      const actual = new Map(solids(court).map(solid => [solid.role, solid]));
      for (const name of ['west', 'east']) {
        const end = actual.get(`${name}-edging-end`), body = actual.get(`${name}-edging`);
        const startVertices = end.vertices.filter(vertex => Math.abs(vertex.z - end.bounds.min.z) < EPSILON);
        const frontVertices = end.vertices.filter(vertex => Math.abs(vertex.z - end.bounds.max.z) < EPSILON);
        assert.ok(Math.abs(Math.max(...startVertices.map(vertex => vertex.y)) - court.position.y - .07) < EPSILON);
        assert.ok(Math.abs(Math.max(...frontVertices.map(vertex => vertex.y)) - court.position.y - .012) < EPSILON);
        const center = end.bounds.getCenter(new THREE.Vector3());
        const contact = new THREE.Vector3(center.x, court.position.y + .035, end.bounds.min.z);
        assert.ok(onCourtSurface(end, contact)); assert.ok(onCourtSurface(body, contact));
        assert.ok(onCourtSurface(end, new THREE.Vector3(center.x, court.position.y + .041, center.z)));
        assert.ok(onCourtSurface(end, new THREE.Vector3(center.x, court.position.y, center.z)));
      }
      const frontage = new THREE.Box3(
        new THREE.Vector3(4.6, .125, -4.71), new THREE.Vector3(8.8, .245, -4.25));
      for (const solid of actual.values()) if (!solid.role.includes('entry'))
        assert.ok(!volumeOverlap(solid.bounds, frontage), `${solid.role}: false front berm`);
    } finally { court.dispose(); }
  }
});

test('both tiers retain identical access and drainage forms; only broad grate repetition changes', () => {
  const low = tankTerminalCourt(THREE, fixture(), { detail: false });
  const high = tankTerminalCourt(THREE, fixture(), { detail: true });
  try {
    const structural = group => solids(group).filter(solid => !solid.role.includes('-grate-'))
      .map(solid => ({ role: solid.role, vertices: solid.vertices.map(vertex => vertex.toArray()) }));
    assert.deepEqual(structural(low), structural(high));
    assert.deepEqual(low.userData.exclusions, high.userData.exclusions);
    assert.deepEqual(low.userData.circulation, high.userData.circulation);
    for (const [court, count, triangles] of [[low, 11, 496], [high, 22, 628]]) {
      const bars = solids(court).filter(solid => solid.role.includes('-grate-'));
      assert.equal(bars.length, count);
      assert.deepEqual(court.userData.geometryCounts, { drawObjects: 4, triangles });
      for (const bar of bars) {
        const axis = bar.role.startsWith('rear') ? 'x' : 'z';
        assert.ok(Math.abs(bar.bounds.max[axis] - bar.bounds.min[axis] - .048) < EPSILON);
      }
    }
  } finally { low.dispose(); high.dispose(); }
});

test('translated fixtures and yawed tanks use the same parent coordinates without mutating source assets', () => {
  const input = fixture(), offset = [-10.3, -1.375, 9.8];
  input.position = input.position.map((value, index) => value + offset[index]);
  input.tanks.forEach((tank, index) => {
    tank.position = tank.position.map((value, axis) => value + offset[axis]); tank.rotation = index * .37;
  });
  const before = structuredClone(input);
  for (const detail of [false, true]) {
    const { court, tanks, gallery, dispose } = consumer(detail, input);
    try {
      const lower = [...solids(tanks), ...solids(gallery)];
      for (const added of solids(court)) for (const part of lower)
        assert.ok(horizontalGap(added.bounds, part.bounds) >= .06 - EPSILON);
      assert.deepEqual(input, before);
    } finally { dispose(); }
  }
});

test('court disposal leaves the real tank/manifold resources alive and every lower-asset transform unchanged', () => {
  for (const detail of [false, true]) {
    const { court, tanks, gallery, dispose } = consumer(detail);
    const before = [tanks, gallery].map(group => ({
      metadata: structuredClone(group.userData),
      matrices: group.children.map(mesh => [...mesh.instanceMatrix.array]),
    }));
    const lower = new Set([...resources(tanks), ...resources(gallery)]), disposed = new Set();
    lower.forEach(resource => resource.addEventListener('dispose', () => disposed.add(resource)));
    assert.ok([...resources(court)].every(resource => !lower.has(resource)));
    court.dispose(); court.dispose();
    assert.equal(disposed.size, 0);
    for (const [index, group] of [tanks, gallery].entries()) {
      assert.deepEqual(group.userData, before[index].metadata);
      assert.deepEqual(group.children.map(mesh => [...mesh.instanceMatrix.array]), before[index].matrices);
      assert.ok(solids(group).length > 0);
    }
    dispose();
    assert.equal(disposed.size, lower.size);
  }
});

test('larger valid lots and reordered fixtures retain grounded clear circulation within the frozen gallery contract', () => {
  for (const [width, depth] of [[4.1, 3.2], [5.4, 4.2], [20, 20]]) for (const detail of [false, true]) {
    const input = fixture(); input.width = width; input.depth = depth; input.tanks.reverse();
    const { court, tanks, gallery, dispose } = consumer(detail, input);
    try {
      const lower = [...solids(tanks), ...solids(gallery)];
      for (const added of solids(court)) for (const part of lower)
        assert.ok(horizontalGap(added.bounds, part.bounds) >= .06 - EPSILON);
      assert.equal(court.children.length, 4);
      assert.ok(court.userData.geometryCounts.triangles <= 2000);
      const envelope = new THREE.Box3().setFromObject(court);
      assert.ok(envelope.min.x >= input.position[0] - width / 2 - EPSILON);
      assert.ok(envelope.max.x <= input.position[0] + width / 2 + EPSILON);
      assert.ok(envelope.min.z >= input.position[2] - depth / 2 - EPSILON);
      assert.ok(envelope.max.z <= input.position[2] + depth / 2 + EPSILON);
    } finally { dispose(); }
  }
});

test('shallow valid tank layouts retain safe entries instead of forcing a flare into the gallery', () => {
  for (const depth of [2.64, 2.9, 3]) for (const detail of [false, true]) {
    const input = fixture(); input.depth = depth;
    input.tanks = [-.4, .4].flatMap(x => [-.4, 0].map(z => ({
      position: [input.position[0] + x, input.position[1], input.position[2] + z],
      radius: .08, height: .64,
    })));
    const { court, tanks, gallery, dispose } = consumer(detail, input);
    try {
      const added = solids(court), lower = [...solids(tanks), ...solids(gallery)];
      for (const part of added) for (const existing of lower)
        assert.ok(horizontalGap(part.bounds, existing.bounds) >= .06 - EPSILON,
          `${part.role} clears ${existing.role}`);
      const flares = added.filter(part => part.role.endsWith('entry-flare'));
      assert.equal(flares.length, depth < 3 ? 0 : 2);
      for (const role of court.userData.circulation) assert.ok(added.some(part => part.role === role));
    } finally { dispose(); }
  }
});

test('fresh scoped resources, deterministic buffers and independent idempotent disposal have no orphan allocations', () => {
  const snapshot = group => ({
    position: group.position.toArray(), data: structuredClone(group.userData),
    meshes: group.children.map(mesh => ({
      name: mesh.name, position: [...mesh.geometry.attributes.position.array],
      normal: [...mesh.geometry.attributes.normal.array], index: [...mesh.geometry.index.array],
      color: mesh.material.color.getHex(),
    })),
  });
  for (const detail of [false, true]) {
    const allocated = new Set(), wrapped = { ...THREE }, input = fixture();
    for (const name of ['BufferGeometry', 'MeshStandardMaterial'])
      wrapped[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const a = tankTerminalCourt(wrapped, input, { detail }), b = tankTerminalCourt(THREE, fixture(), { detail });
    assert.deepEqual(resources(a), allocated); assert.equal(allocated.size, 8);
    assert.ok([...allocated].every(resource => !resources(b).has(resource)));
    assert.deepEqual(snapshot(a), snapshot(b));
    input.position[0] = 80; input.tanks[0].position[0] = 50; input.tanks[0].radius = 5;
    assert.deepEqual(snapshot(a), snapshot(b));
    const events = new Map([...allocated, ...resources(b)].map(resource => [resource, 0]));
    for (const resource of events.keys()) resource.addEventListener('dispose', () => events.set(resource, events.get(resource) + 1));
    a.dispose(); a.userData.disposed = false; a.dispose();
    for (const resource of allocated) assert.equal(events.get(resource), 1);
    for (const resource of resources(b)) assert.equal(events.get(resource), 0);
    assert.ok(solids(b).length > 0);
    b.dispose(); b.dispose(); assert.ok([...events.values()].every(count => count === 1));
  }
});

test('invalid input, missing clearance and late malformed tanks reject before any THREE access or allocation', () => {
  const bad = [
    undefined, null, {}, ...[0, -1, NaN, Infinity, Number.MAX_VALUE, '4.2', 3.8].map(width => ({ ...fixture(), width })),
    ...[0, -1, NaN, Infinity, '3.3', 2.8].map(depth => ({ ...fixture(), depth })),
    ...[undefined, null, [], [0, 0], [0, 0, 0, 0], new Array(3), [0, NaN, 0], ['0', 0, 0], [1e8, 0, 0]]
      .map(position => ({ ...fixture(), position })),
    ...[null, [], {}, new Array(4), fixture().tanks.slice(1)].map(tanks => ({ ...fixture(), tanks })),
  ];
  for (const changes of [
    { radius: 0 }, { radius: Infinity }, { height: -.1 }, { height: '1' }, { rotation: NaN },
    { position: [7.42, .2, -5.51] }, { position: [6.7, .125, -5.51] }, { position: [7.42, .125, -5.4] },
    { position: [7.42, .125, -4.8] }, { position: [7.42, .125, -7.1] },
  ]) {
    const input = fixture(); Object.assign(input.tanks[3], changes); bad.push(input);
  }
  let reads = 0;
  const forbidden = new Proxy({}, { get() { reads++; throw new Error('THREE touched before validation'); } });
  for (const input of bad) assert.throws(() => tankTerminalCourt(forbidden, input), /[Tt]ank terminal court/);
  for (const options of [null, false, [], { detail: 1 }, { detail: 'true' }, { detail: null }])
    assert.throws(() => tankTerminalCourt(forbidden, fixture(), options), /[Tt]ank terminal court/);
  assert.equal(reads, 0);
});
