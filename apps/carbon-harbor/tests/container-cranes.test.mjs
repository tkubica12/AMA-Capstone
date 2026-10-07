import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { containerCranes } from '../src/container-cranes.mjs';
import { cargoContainers } from '../src/cargo-containers.mjs';
import { PORT_PROFILE as TANGIER } from '../src/port-profile-tangier.mjs';
import { PORT_PROFILE as BARCELONA } from '../src/port-profile-barcelona.mjs';
import { PORT_COMPOSITION_PLAN, portCompositionNativeCameras } from '../scripts/asset-diagnostic.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const origin = { position: [0, 0, 0] };
const near = (a, b, tolerance = 2e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const dispose = group => {
  group.children.forEach(mesh => mesh.dispose());
  resources(group).forEach(resource => resource.dispose());
};
const rootMatrix = fixture => new THREE.Matrix4().makeRotationY(fixture.rotation ?? 0).setPosition(...fixture.position);
const point = (positions, index) => new THREE.Vector3().fromBufferAttribute(positions, index);
const triangles = group => group.children.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3 * mesh.count, 0);

function inspect(group, fixtures) {
  const result = fixtures.map(() => ({ parts: new Map(), bounds: new THREE.Box3(), triangles: 0, draws: new Set() }));
  const worldBounds = new THREE.Box3(), inverseFrames = fixtures.map(fixture => rootMatrix(fixture).invert());
  group.updateMatrixWorld(true);
  for (const mesh of group.children) {
    assert.ok(mesh.isInstancedMesh);
    assert.equal(mesh.count, mesh.userData.parts.length);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    const positions = mesh.geometry.attributes.position, normals = mesh.geometry.attributes.normal, indices = mesh.geometry.index.array;
    mesh.geometry.computeBoundingBox();
    const geometryBounds = mesh.geometry.boundingBox;
    assert.ok(positions.array.every(Number.isFinite)); assert.ok(normals.array.every(Number.isFinite));
    assert.ok(indices.every(index => Number.isInteger(index) && index >= 0 && index < positions.count));
    assert.equal(indices.length % 3, 0);
    const planes = [];
    for (let vertex = 0; vertex < normals.count; vertex++) near(point(normals, vertex).length(), 1);
    for (let index = 0; index < indices.length; index += 3) {
      const [a, b, c] = [...indices.slice(index, index + 3)].map(vertex => point(positions, vertex));
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      assert.ok(normal.lengthSq() > 1e-16);
      assert.ok(normal.dot(point(normals, indices[index])) > 0, 'outward winding');
      normal.normalize(); planes.push(new THREE.Plane().setFromNormalAndCoplanarPoint(normal, a));
    }
    for (let instance = 0; instance < mesh.count; instance++) {
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(instance, matrix); matrix.premultiply(mesh.matrixWorld);
      assert.ok(matrix.determinant() > 0);
      const { fixtureIndex, id, role } = mesh.userData.parts[instance], target = result[fixtureIndex];
      assert.ok(!target.parts.has(id), `duplicate part ${id}`);
      const transformed = [], bounds = new THREE.Box3();
      for (let vertex = 0; vertex < positions.count; vertex++) {
        const world = point(positions, vertex).applyMatrix4(matrix);
        worldBounds.expandByPoint(world); transformed.push(world);
        const local = world.clone().applyMatrix4(inverseFrames[fixtureIndex]);
        bounds.expandByPoint(local); target.bounds.expandByPoint(local);
      }
      for (let index = 0; index < indices.length; index += 3) {
        const [a, b, c] = [...indices.slice(index, index + 3)].map(vertex => transformed[vertex]);
        assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() > 1e-20, `${id}: transformed triangle collapsed`);
      }
      const smallest = Math.min(...[0, 1, 2].map(column => new THREE.Vector3().setFromMatrixColumn(matrix, column).length()));
      const inverse = matrix.clone().invert();
      target.parts.set(id, {
        id, role, bounds, matrix,
        contains: world => {
          const local = new THREE.Vector3(...world).applyMatrix4(inverse);
          return geometryBounds.clone().expandByScalar(2e-6 / smallest).containsPoint(local) &&
            planes.every(plane => plane.distanceToPoint(local) <= 2e-6 / smallest);
        },
      });
      target.triangles += indices.length / 3; target.draws.add(mesh);
    }
  }
  result.forEach((fixture, index) => {
    for (const [end, expected] of [['min', [-.31, 0, -.62723288]], ['max', [.31, 1.5775, 1.03723288]]])
      for (let axis = 0; axis < 3; axis++) {
        near(fixture.bounds[end].getComponent(axis), expected[axis]);
        near(group.userData.attachments[index].localBounds[end][axis], fixture.bounds[end].getComponent(axis));
      }
    assert.ok(fixture.triangles <= 6500); assert.ok(fixture.draws.size <= 12);
  });
  for (const end of ['min', 'max']) for (let axis = 0; axis < 3; axis++)
    near(group.userData.bounds[end][axis], worldBounds[end].getComponent(axis));
  return result;
}

test('both tiers have finite, outward, nondegenerate actual triangles and the frozen bounds under rotation', () => {
  for (const detail of [true, false]) for (const rotation of [0, Math.PI / 2, Math.PI, -.67]) {
    const fixtures = [{ position: [-.95, .14, .49], rotation }, { position: [.95, .14, .49], rotation }];
    const group = containerCranes(THREE, fixtures, { detail });
    assert.equal(group.name, 'container-cranes'); assert.equal(group.userData.assetFamily, 'container-cranes-v1');
    const actual = inspect(group, fixtures);
    assert.equal(group.children.length, 6);
    assert.equal(actual[0].triangles, actual[1].triangles);
    dispose(group);
  }
});

test('every named support is inside both real solids and all parts connect back to ground wheels', () => {
  for (const detail of [true, false]) {
    const fixtures = [{ position: [2, .14, -3], rotation: -.41 }];
    const group = containerCranes(THREE, fixtures, { detail }), [{ parts }] = inspect(group, fixtures);
    const attachment = group.userData.attachments[0], edges = new Map([...parts.keys()].map(id => [id, new Set()]));
    for (const contact of attachment.contacts) {
      const [a, b] = contact.parts.map(id => parts.get(id));
      assert.ok(a && b, `missing solid: ${contact.name}`);
      assert.ok(a.contains(contact.point), `${contact.name}: misses ${a.id}`);
      assert.ok(b.contains(contact.point), `${contact.name}: misses ${b.id}`);
      edges.get(a.id).add(b.id); edges.get(b.id).add(a.id);
    }
    assert.equal(attachment.feet.length, 8);
    for (const foot of attachment.feet) {
      const solid = parts.get(foot.name);
      assert.equal(solid.role, 'travel-wheel'); assert.ok(solid.contains(foot.point));
      near(foot.point[1], fixtures[0].position[1]); near(solid.bounds.min.y, 0);
    }
    const seen = new Set(), pending = [attachment.feet[0].name];
    while (pending.length) {
      const id = pending.pop();
      if (seen.has(id)) continue;
      seen.add(id); pending.push(...edges.get(id));
    }
    assert.deepEqual([...seen].sort(), [...parts.keys()].sort(), 'no disconnected fittings or unsupported islands');
    dispose(group);
  }
});

test('independent structural probes verify foot/header load paths, twin truss chords and four hoist ropes', () => {
  for (const detail of [true, false]) {
    const group = containerCranes(THREE, [origin], { detail }), [{ parts }] = inspect(group, [origin]);
    const byRole = role => [...parts.values()].filter(part => part.role === role);
    assert.equal(byRole('portal-leg').length, 4); assert.equal(byRole('portal-header').length, 2);
    assert.equal(byRole('boom-lower-chord').length, 2); assert.equal(byRole('boom-upper-chord').length, 2);
    for (const chord of [...byRole('boom-lower-chord'), ...byRole('boom-upper-chord')]) {
      near(chord.bounds.min.z, -.625); near(chord.bounds.max.z, 1.025);
    }
    assert.equal(byRole('hoist-rope').length, 4); assert.equal(byRole('twistlock').length, 4);
    for (const [index, z] of [-.29, .01].entries()) for (const side of [-1, 1]) {
      const bottom = [side * .268, .072, z], top = [side * .18, 1.29, z];
      assert.ok(parts.get(`foot-${side}-${index}`).contains(bottom));
      assert.ok(parts.get(`leg-${side}-${index}`).contains(bottom));
      assert.ok(parts.get(`leg-${side}-${index}`).contains(top));
      assert.ok(parts.get(`header-${index}`).contains(top));
      assert.ok(parts.get(`header-${index}`).contains([side * .064, 1.322, z]));
      assert.ok(parts.get(`lower-chord-${side}`).contains([side * .064, 1.322, z]));
    }
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      const z = .86 + end * .055, rope = parts.get(`hoist-${side}-${end}`);
      for (const y of [.83, 1, 1.294]) assert.ok(rope.contains([side * .061, y, z]));
      assert.ok(parts.get('trolley').contains([side * .061, 1.294, z]));
      assert.ok(parts.get(`spreader-pickup-${end}`).contains([side * .061, .83, z]));
    }
    for (const key of ['boomRear', 'boomTip', 'trolley'])
      assert.ok([...parts.values()].some(part => part.contains(group.userData.attachments[0][key])), key);
    const spreader = new THREE.Box3();
    for (const part of [...parts.values()].filter(part => part.role.startsWith('spreader-') || part.role === 'twistlock'))
      spreader.union(part.bounds);
    for (const [end, expected] of [['min', [-.1, .75, .76]], ['max', [.1, .83, .96]]])
      expected.forEach((value, axis) => near(spreader[end].getComponent(axis), value));
    assert.deepEqual(group.userData.attachments[0].spreader, [0, .79, .86]);
    assert.deepEqual(group.userData.attachments[0].loadPlane, [0, .75, .86]);
    // The middle is deliberately open, not a solid suspended cube.
    assert.ok(![...parts.values()].filter(part => part.role.startsWith('spreader-')).some(part => part.contains([0, .8, .86])));
    dispose(group);
  }
});

test('coarse preserves structural sockets, footprint and support silhouette while omitting small fittings', () => {
  const detailed = containerCranes(THREE, [origin]), coarse = containerCranes(THREE, [origin], { detail: false });
  const [a] = inspect(detailed, [origin]), [b] = inspect(coarse, [origin]);
  const sockets = attachment => Object.fromEntries(Object.entries(attachment).filter(([key]) => !['contacts', 'localBounds'].includes(key)));
  assert.deepEqual(sockets(detailed.userData.attachments[0]), sockets(coarse.userData.attachments[0]));
  assert.deepEqual(detailed.userData.attachments[0].localBounds, coarse.userData.attachments[0].localBounds);
  for (const role of ['travel-wheel', 'bogie', 'portal-leg', 'portal-knee', 'portal-header', 'boom-lower-chord',
    'boom-upper-chord', 'operator-cab', 'trolley', 'hoist-rope', 'spreader-end', 'spreader-side', 'twistlock']) {
    const get = parts => [...parts.values()].filter(part => part.role === role).map(part => [part.id, part.bounds]);
    assert.deepEqual(get(a.parts), get(b.parts), role);
  }
  assert.ok([...a.parts.values()].some(part => part.role === 'ladder-rung'));
  assert.ok(![...b.parts.values()].some(part => part.role === 'ladder-rung'));
  assert.ok(triangles(coarse) < triangles(detailed) * .75);
  dispose(detailed); dispose(coarse);
});

test('batch count stays six across fixtures and construction is deterministic without mutating inputs', () => {
  const fixtures = Array.from({ length: 12 }, (_, index) => ({ position: [index * 2, .14, .49], rotation: index * .13 }));
  const before = structuredClone(fixtures), first = containerCranes(THREE, fixtures), second = containerCranes(THREE, fixtures);
  assert.equal(first.children.length, 6); assert.ok(triangles(first) <= 12 * 6500);
  assert.deepEqual(fixtures, before); assert.deepEqual(first.userData, second.userData);
  first.children.forEach((mesh, index) => {
    assert.deepEqual(mesh.geometry.attributes.position.array, second.children[index].geometry.attributes.position.array);
    assert.deepEqual(mesh.instanceMatrix.array, second.children[index].instanceMatrix.array);
    assert.deepEqual(mesh.userData, second.children[index].userData);
  });
  fixtures[0].position[0] = 100;
  assert.deepEqual(first.userData.fixtures, before);
  first.userData.fixtures[1].position[0] = 200; assert.deepEqual(second.userData.fixtures, before);
  dispose(first); dispose(second);
});

test('only used resources are allocated and independent calls survive complete disposal of another', () => {
  for (const detail of [false, true]) {
    const allocated = [], tracked = { ...THREE };
    for (const name of ['BoxGeometry', 'CylinderGeometry', 'PlaneGeometry', 'BufferGeometry', 'MeshStandardMaterial'])
      tracked[name] = new Proxy(THREE[name], {
        construct(target, args) { const resource = Reflect.construct(target, args); allocated.push(resource); return resource; },
      });
    const first = containerCranes(tracked, [origin], { detail }), second = containerCranes(THREE, [origin], { detail });
    assert.deepEqual(new Set(allocated), resources(first));
    assert.equal(resources(first).size, 8);
    assert.ok([...resources(first)].every(resource => !resources(second).has(resource)));
    const events = [new Map(), new Map()];
    for (const [index, group] of [first, second].entries())
      for (const resource of [...resources(group), ...group.children])
        resource.addEventListener('dispose', () => events[index].set(resource, (events[index].get(resource) ?? 0) + 1));
    dispose(first);
    assert.equal(events[1].size, 0); assert.equal(events[0].size, 14);
    inspect(second, [origin]); dispose(second); assert.equal(events[1].size, 14);
    assert.ok(events.every(map => [...map.values()].every(count => count === 1)));
  }
});

test('malformed, sparse and unrenderable inputs reject before any resource allocation', () => {
  const invalid = [null, {}, [], [null], Array(1), [{}],
    ...[null, [0, 0], [0, , 0], [0, NaN, 0], [Infinity, 0, 0], ['0', 0, 0], [1e30, 0, 0],
      [Number.MAX_VALUE, 0, 0]].map(position => [{ position }]),
    ...[null, '0', NaN, Infinity].map(rotation => [{ ...origin, rotation }]),
    [origin, { position: [0, NaN, 0] }]];
  const allocation = class { constructor() { assert.fail('allocated before validation'); } };
  const guarded = { ...THREE, BoxGeometry: allocation, CylinderGeometry: allocation, PlaneGeometry: allocation, BufferGeometry: allocation, MeshStandardMaterial: allocation };
  for (const fixtures of invalid) assert.throws(() => containerCranes(guarded, fixtures), /crane/i);
  assert.throws(() => containerCranes(guarded, [{ ...origin, uncloneable: () => {} }]), { name: 'DataCloneError' });
  for (const detail of [null, 0, 'true', {}]) assert.throws(() => containerCranes(guarded, [origin], { detail }), /boolean/);
  assert.throws(() => containerCranes(null, [origin]), /THREE/);
});

test('report actual per-fixture budgets', t => {
  for (const detail of [true, false]) {
    const group = containerCranes(THREE, [origin], { detail }), [actual] = inspect(group, [origin]);
    assert.equal(actual.triangles - (detail ? 1768 : 1108), 52);
    assert.ok(actual.draws.size <= 6);
    t.diagnostic(`${detail ? 'detail' : 'coarse'}: ${actual.triangles} triangles, ${actual.draws.size} draw objects, bounds ${JSON.stringify(group.userData.attachments[0].localBounds)}`);
    dispose(group);
  }
});

test('flush running surfaces touch every unchanged wheel and bedding is seated on the actual quay plane', () => {
  for (const detail of [true, false]) {
    const fixtures = [-.95, .95].map(x => ({ position: [x, .14, .49] }));
    const group = containerCranes(THREE, fixtures, { detail }), inspected = inspect(group, fixtures);
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.14);
    // Flat top inside world.mjs main-quay's .035 bevel, not its larger AABB.
    const a = new THREE.Vector3(-1.765, .14, -.89), b = new THREE.Vector3(1.765, .14, -.89);
    const c = new THREE.Vector3(1.765, .14, .89), d = new THREE.Vector3(-1.765, .14, .89);
    const support = [new THREE.Triangle(a, b, c), new THREE.Triangle(a, c, d)];
    inspected.forEach(({ parts }, fixtureIndex) => {
      const frame = rootMatrix(fixtures[fixtureIndex]);
      for (const side of [-1, 1]) {
        const head = parts.get(`running-head-${side}`);
        near(head.bounds.min.y, 0); near(head.bounds.max.y, 0);
        near(head.bounds.min.z, -.4); near(head.bounds.max.z, .24);
        for (const [index, z] of [-.29, .01].entries()) for (const end of [-1, 1]) {
          const socket = new THREE.Vector3(side * .268, 0, z + end * .04).applyMatrix4(frame).toArray();
          assert.ok(parts.get(`foot-${side}-${index}-wheel-${end}`).contains(socket));
          assert.ok(head.contains(socket));
          near(ground.distanceToPoint(new THREE.Vector3(...socket)), 0);
        }
        for (const edge of [-1, 1]) {
          const bed = parts.get(`running-bed-${side}-${edge}`);
          near(bed.bounds.min.y, 0); near(bed.bounds.max.y, .003);
          const seam = new THREE.Vector3(side * .268 + edge * .01, 0, -.08).applyMatrix4(frame).toArray();
          assert.ok(head.contains(seam)); assert.ok(bed.contains(seam));
        }
      }
      for (const part of [...parts.values()].filter(part => part.role.startsWith('running-'))) {
        for (const x of [part.bounds.min.x, part.bounds.max.x]) for (const z of [part.bounds.min.z, part.bounds.max.z]) {
          const bottom = new THREE.Vector3(x, 0, z).applyMatrix4(frame);
          near(ground.distanceToPoint(bottom), 0);
          assert.ok(support.some(triangle => triangle.containsPoint(bottom)), `${part.id}: overhangs quay support`);
        }
      }
    });
    const rail = group.children.find(mesh => mesh.name === 'crane-rail-rail');
    assert.ok(rail.material.polygonOffset); assert.equal(rail.material.polygonOffsetFactor, -1);
    dispose(group);
  }
});

test('new running strips clear actual neighboring container geometry and existing quay fixtures', () => {
  for (const detail of [true, false]) {
    const fixtures = [-.95, .95].map(x => ({ position: [x, .14, .49] }));
    const group = containerCranes(THREE, fixtures, { detail }), inspected = inspect(group, fixtures);
    const containers = cargoContainers(THREE, Array.from({ length: 18 }, (_, i) => ({
      position: [-1.3 + i % 6 * .44, .14 + Math.floor(i / 6) * .16, .05], width: .23, height: .16, depth: .36,
    })), { detail });
    const occupied = [];
    for (const mesh of containers.children) for (let i = 0; i < mesh.count; i++) {
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(i, matrix);
      const bounds = new THREE.Box3(), vertices = mesh.geometry.attributes.position;
      for (let vertex = 0; vertex < vertices.count; vertex++) bounds.expandByPoint(point(vertices, vertex).applyMatrix4(matrix));
      occupied.push(bounds);
    }
    // Read-only production dimensions: buildings/silos/lane behind the tracks;
    // copper quay edge ahead; lamps and side barriers outside both track pairs.
    occupied.push(new THREE.Box3(new THREE.Vector3(-1.58, .14, -.69), new THREE.Vector3(1.58, .92, -.125)));
    occupied.push(new THREE.Box3(new THREE.Vector3(-1.675, .147, .7825), new THREE.Vector3(1.675, .159, .8175)));
    inspected.forEach(({ parts }, index) => {
      for (const part of [...parts.values()].filter(part => part.role.startsWith('running-'))) {
        const bounds = part.bounds.clone().applyMatrix4(rootMatrix(fixtures[index]));
        assert.ok(occupied.every(obstacle => !bounds.intersectsBox(obstacle)), `${part.id}: collides with production obstacle`);
      }
    });
    dispose(group); dispose(containers);
  }
});

test('production diagonal envelope and upper chord top are retained without an enlarged boom', t => {
  const old = new THREE.Group(), material = new THREE.MeshBasicMaterial();
  const box = (size, position) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.fromArray(position); old.add(mesh);
  };
  const beam = (from, to, radius) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), direction = b.clone().sub(a);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), 6), material);
    mesh.position.copy(a.add(b).multiplyScalar(.5));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()); old.add(mesh);
  };
  for (const z of [-.29, .01]) {
    for (const side of [-1, 1]) beam([side * .28, .01, z], [side * .18, 1.32, z], .028);
    beam([-.28, .01, z], [.18, 1.32, z], .012); box([.62, .08, .08], [0, 1.31, z]);
  }
  for (const y of [1.32, 1.56]) box([.045, .035, 1.65], [0, y, .2]);
  for (let section = 0; section < 6; section++) {
    const z = -.62 + section * .275;
    beam([0, 1.32, z], [0, 1.56, z + .275], .011);
    beam([0, 1.56, z], [0, 1.32, z + .275], .011);
  }
  box([.16, .18, .15], [.17, 1.22, -.29]); box([.035, .1, .1], [.255, 1.24, -.29]);
  box([.026, .46, .026], [0, 1.07, .86]); box([.2, .08, .2], [0, .79, .86]);
  old.updateMatrixWorld(true);
  const baseline = new THREE.Box3().setFromObject(old, true);
  for (const detail of [true, false]) {
    const group = containerCranes(THREE, [origin], { detail }), [actual] = inspect(group, [origin]);
    for (const end of ['min', 'max']) for (const axis of ['x', 'z']) near(actual.bounds[end][axis], baseline[end][axis]);
    near(actual.bounds.max.y, baseline.max.y); near(actual.bounds.min.y, 0);
    dispose(group);
  }
  t.diagnostic(`Original actual local bounds: ${JSON.stringify({ min: baseline.min.toArray(), max: baseline.max.toArray() })}; original feet floated above local ground.`);
  old.children.forEach(mesh => mesh.geometry.dispose()); material.dispose();
});

test('header shoes replace four subpixel slits without changing any coarse instances or sockets', () => {
  const fixtures = [origin, { position: [2, .14, -3], rotation: -.41 }];
  const coarse = containerCranes(THREE, fixtures, { detail: false });
  const detailed = containerCranes(THREE, [origin]);
  try {
    // Captured before the detail-only replacement; includes the real Float32
    // instances, indexed geometry, material settings and all attachment metadata.
    const snapshot = {
      userData: coarse.userData,
      children: coarse.children.map(mesh => ({
        name: mesh.name, count: mesh.count, parts: mesh.userData.parts,
        matrix: [...mesh.instanceMatrix.array], position: [...mesh.geometry.attributes.position.array],
        normal: [...mesh.geometry.attributes.normal.array], uv: [...mesh.geometry.attributes.uv.array],
        index: [...mesh.geometry.index.array],
        material: {
          color: mesh.material.color.toArray(), roughness: mesh.material.roughness, metalness: mesh.material.metalness,
          polygonOffset: mesh.material.polygonOffset, polygonOffsetFactor: mesh.material.polygonOffsetFactor,
          polygonOffsetUnits: mesh.material.polygonOffsetUnits,
        },
      })),
    };
    assert.equal(createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'),
      'ab60833a120e45e65a33b391ad4ee3068662466b853418bccd68eb5847e9b428');
    const [{ parts }] = inspect(detailed, [origin]);
    const shoes = [...parts.values()].filter(part => part.role === 'header-shoe');
    assert.equal(shoes.length, 4);
    assert.ok(![...parts.values()].some(part => part.role === 'machinery-louvre'));
    assert.equal(triangles(detailed), 1820); assert.equal(detailed.children.length, 6);
    assert.equal(resources(detailed).size, 8);
    for (const [index, z] of [-.29, .01].entries()) for (const side of [-1, 1]) {
      const shoe = parts.get(`header-shoe-${side}-${index}`);
      const leg = parts.get(`leg-${side}-${index}`), header = parts.get(`header-${index}`);
      const lower = [side * (.268 - .088 * (1.22 - .07) / 1.22), 1.22, z];
      const upper = [side * .18, 1.29, z];
      assert.ok(shoe.contains(lower) && leg.contains(lower));
      assert.ok(shoe.contains(upper) && header.contains(upper));
      near(shoe.bounds.min.y, 1.2); near(shoe.bounds.max.y, 1.32);
    }
  } finally { dispose(coarse); dispose(detailed); }
});

test('joint seats resolve at frozen native framing without covering any projected live cargo solid', t => {
  const native = portCompositionNativeCameras(THREE);
  for (const profile of [TANGIER, BARCELONA]) {
    const layout = profile.container.layout;
    const craneFixtures = layout.craneXs.map(x => ({ position: [x, .14, .49] }));
    const cranes = containerCranes(THREE, craneFixtures);
    const cargo = cargoContainers(THREE, profile.container.stackHeights.flatMap((count, column) =>
      Array.from({ length: count }, (_, level) => ({
        position: [layout.stacks[column][0], .14 + level * .16, layout.stacks[column][1]],
        width: .23, height: .16, depth: .36,
      }))));
    try {
      for (const kind of ['native', 'diagnostic']) {
        const view = kind === 'native' ? { ...native[profile.portId], viewport: [574, 360] } :
          PORT_COMPOSITION_PLAN.components.find(value => value.portId === profile.portId);
        const [width, height] = view.viewport;
        const camera = new THREE.PerspectiveCamera(view.fov, width / height, .05, 500);
        camera.position.fromArray(view.position); camera.lookAt(...view.target); camera.zoom = view.zoom;
        camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        const project = value => {
          value.project(camera); return new THREE.Vector2((value.x + 1) * width / 2, (1 - value.y) * height / 2);
        };
        const projected = (group, role) => group.children.flatMap(mesh =>
          Array.from({ length: mesh.count }, (_, index) => {
            const part = mesh.userData.parts[index];
            if (role && part.role !== role) return null;
            const matrix = new THREE.Matrix4(), bounds = new THREE.Box2();
            mesh.getMatrixAt(index, matrix);
            for (let vertex = 0; vertex < mesh.geometry.attributes.position.count; vertex++)
              bounds.expandByPoint(project(point(mesh.geometry.attributes.position, vertex).applyMatrix4(matrix)));
            return { ...part, bounds };
          }).filter(Boolean));
        const shoes = projected(cranes, 'header-shoe'), cargoParts = projected(cargo);
        assert.equal(shoes.length, craneFixtures.length * 4);
        for (const shoe of shoes) {
          const pixels = shoe.bounds.getSize(new THREE.Vector2());
          assert.ok(pixels.x > 5 && pixels.y > 7, `${profile.portId}/${shoe.id}: subpixel seat`);
          // Disjoint screen AABBs are deliberately more conservative than a
          // depth or silhouette test; this does not establish unchanged shadows.
          assert.ok(cargoParts.every(part => !shoe.bounds.intersectsBox(part.bounds)),
            `${profile.portId}/${kind}/${shoe.id}: added geometry overlaps projected cargo`);
        }
        const exposure = [];
        for (const fixture of craneFixtures) for (const side of [-1, 1]) for (const z of [-.29, .01]) {
          const world = y => new THREE.Vector3(fixture.position[0] + side * .18, y + .14, z + .49);
          const pixels = project(world(1.255)).distanceTo(project(world(1.2)));
          assert.ok(pixels > 2, 'seat must expose a visible lower shoulder below the unchanged header');
          exposure.push(pixels);
        }
        const sizes = shoes.map(shoe => shoe.bounds.getSize(new THREE.Vector2()).toArray());
        t.diagnostic(JSON.stringify({ port: profile.portId, kind, shoePixels: sizes,
          exposedShoulderPixels: exposure, projectedCargoOverlaps: 0 }));
      }
    } finally { dispose(cranes); dispose(cargo); }
  }
});
